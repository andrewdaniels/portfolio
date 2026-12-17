// A client's project space: timeline on top, documents, phases and files on the left, and meetings,
// action items, links (and, for Andrew, the team) on the right. The dashboard renders it editable;
// the client portal renders it read only, except that clients can tick off their own action items.
//
//   projectSpace({ data, editable, onSave(data), onToggleAction(action), api })
import { h } from '/sign/esign.js';
import { datePicker, timePicker } from '/sign/admin/datepicker.js';
import { emailChips, sdDialog } from '/sign/admin/send-dialog.js';
import { gantt, shortRange, longDate, today } from '/portal/gantt.js';
import { richText, richView } from '/portal/richtext.js';

const uid = () => Math.random().toString(16).slice(2, 11).padEnd(9, '0') + Date.now().toString(16).slice(-9);
const STATUS = { planned: 'Planned', active: 'In progress', done: 'Done' };
const tone = { planned: 'neutral', active: 'info', done: 'ok' };
const pill = (label, t = 'neutral') => h('span', { class: `pill t-${t}` }, h('i', { 'aria-hidden': 'true' }), label);
const fmtDay = (s, o = { month: 'short', day: 'numeric' }) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const card = (title, extra, ...body) => h('section', { class: 'sp-card' }, h('div', { class: 'sp-head' }, h('h2', {}, title), extra || null), ...body);
// Main-column sections: the title sits on the page background, the content in a table card.
const block = (title, extra, ...body) => h('section', { class: 'sp-block' }, h('div', { class: 'sp-block-head' }, h('h2', {}, title), extra || null), ...body);
const table = (cols, rows, empty) => h('div', { class: 'sp-table-card' }, rows.length
  ? h('div', { class: 'sp-table-scroll' }, h('table', { class: 'sp-table' },
      h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: c.cls || '', scope: 'col' }, c.label || '')))),
      h('tbody', {}, rows)))
  : h('p', { class: 'muted sp-empty' }, empty));
const ext = (url, label) => h('a', { href: url, target: '_blank', rel: 'noopener' }, label);
const kb = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

export function projectSpace({ data, editable = false, onSave = () => {}, onToggleAction, api }) {
  const d = data;
  d.phases ||= []; d.events ||= []; d.actions ||= []; d.links ||= []; d.members ||= []; d.files ||= []; d.documents ||= [];
  const changed = () => onSave(d);

  // ---------- timeline ----------
  const g = gantt({ phases: d.phases, editable, onChange: (list) => { d.phases = list; phaseList(); changed(); }, onOpen: (p) => phasePanel(p) });
  let importBtn = null;
  if (editable) {
    const withTimeline = d.documents.filter((x) => x.kind === 'proposal' && x.timeline?.length);
    if (withTimeline.length) importBtn = h('button', { class: 'btn ghost sm', type: 'button', onclick: () => importPhases(withTimeline) }, 'Import from proposal');
  }
  const timeline = block('Timeline', importBtn, h('div', { class: 'sp-table-card sp-gantt-card' }, g.el));

  // ---------- documents ----------
  const docLabel = (x) => x.kind === 'proposal'
    ? (x.status === 'accepted' ? pill('Accepted', 'ok') : x.status === 'sent' ? pill('Awaiting review', 'info') : pill('Draft', 'neutral'))
    : (x.status === 'completed' ? pill('Signed', 'ok') : x.status === 'draft' ? pill('Needs countersignature', 'warn') : pill('Awaiting signature', 'info'));
  const documents = card('Documents', null, d.documents.length
    ? h('ul', { class: 'sp-list docs' }, d.documents.map((x) => h('li', {},
        h('div', { class: 'sp-main' },
          h('a', { href: x.url, target: '_blank', rel: 'noopener', class: 'doc-title' }, x.title),
          h('span', { class: 'small' }, `${x.kind === 'proposal' ? 'Proposal' : 'Agreement'} · ${fmtDay(String(x.at).slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}`),
          h('span', { class: 'doc-tags' }, docLabel(x), x.pdf && x.status === 'completed' ? ext(x.pdf, 'PDF') : null)))))
    : h('p', { class: 'muted' }, 'Proposals and agreements will show up here.'));

  // ---------- phases ----------
  const phasesBody = h('div');
  function phaseList() {
    const list = [...d.phases].sort((a, b) => a.start.localeCompare(b.start));
    const days = (p) => Math.round((Date.parse(p.end) - Date.parse(p.start)) / 864e5) + 1;
    phasesBody.replaceChildren(table(
      [{ label: 'Phase' }, { label: 'Dates' }, { label: 'Length', cls: 'num' }, { label: 'Deliverables', cls: 'num' }, { label: 'Status' }, { cls: 'go' }],
      list.map((p) => h('tr', { class: 'clickable', tabindex: '0', onclick: () => phasePanel(p), onkeydown: (e) => e.key === 'Enter' && phasePanel(p) },
        h('td', { class: 'strong' }, p.name),
        h('td', {}, shortRange(p)),
        h('td', { class: 'num' }, `${days(p)} day${days(p) === 1 ? '' : 's'}`),
        h('td', { class: 'num' }, p.links?.length ? String(p.links.length) : '\u2014'),
        h('td', {}, pill(STATUS[p.status] || 'Planned', tone[p.status])),
        h('td', { class: 'go', 'aria-hidden': 'true' }, '\u203a'))),
      editable ? 'Click a day in the timeline to add the first phase.' : 'No phases yet.'));
  }
  phaseList();
  const phases = block('Phases', null, phasesBody);

  // ---------- files and presentations ----------
  const filesBody = h('div');
  function fileList() {
    const groups = new Map();
    for (const f of d.files) { const top = f.path.includes('/') ? f.path.split('/')[0] : ''; (groups.get(top) || groups.set(top, []).get(top)).push(f); }
    const rows = [];
    const when = (f) => f.uploadedAt ? fmtDay(f.uploadedAt.slice(0, 10)) : '';
    const latest = (files) => files.reduce((m, f) => (f.uploadedAt > (m?.uploadedAt || '') ? f : m), null);
    const acts = (open, path) => h('td', { class: 'acts' }, h('span', { class: 'sp-acts' }, open,
      editable ? h('button', { type: 'button', class: 'link-btn danger', onclick: () => removeFiles(path) }, 'Remove') : null));
    for (const [folder, files] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (folder) {
        const index = files.find((f) => f.path === `${folder}/index.html`);
        const size = files.reduce((n, f) => n + f.size, 0);
        rows.push(h('tr', {},
          h('td', { class: 'strong' }, index ? ext(index.url.replace(/index\.html$/, ''), folder.replace(/[-_]+/g, ' ')) : folder.replace(/[-_]+/g, ' ')),
          h('td', {}, index ? 'Presentation' : `Folder \u00b7 ${files.length} ${files.length === 1 ? 'file' : 'files'}`),
          h('td', { class: 'num' }, kb(size)), h('td', {}, when(latest(files))),
          acts(index ? ext(index.url.replace(/index\.html$/, ''), 'Open') : null, folder)));
      } else for (const f of files) rows.push(h('tr', {},
        h('td', { class: 'strong' }, ext(f.url, f.path)),
        h('td', {}, (f.path.split('.').pop() || 'File').toUpperCase()),
        h('td', { class: 'num' }, kb(f.size)), h('td', {}, when(f)),
        acts(ext(f.url, 'Open'), f.path)));
    }
    filesBody.replaceChildren(table([{ label: 'Name' }, { label: 'Type' }, { label: 'Size', cls: 'num' }, { label: 'Updated' }, { cls: 'acts' }], rows,
      editable ? 'Upload a presentation folder (with an index.html) or single files. Only this client\u2019s team can open them.' : 'Presentations and files will show up here.'));
  }
  fileList();
  let uploadBar = null;
  if (editable) {
    const status = h('span', { class: 'small' });
    const pick = (dir) => {
      const input = h('input', { type: 'file', multiple: true, ...(dir ? { webkitdirectory: '' } : {}) });
      input.onchange = () => upload([...input.files], status);
      input.click();
    };
    uploadBar = h('span', { class: 'sp-tools' }, status,
      h('button', { class: 'btn ghost sm', type: 'button', onclick: () => pick(true) }, 'Upload folder'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: () => pick(false) }, 'Upload files'));
  }
  const filesCard = block('Presentations and files', uploadBar, filesBody);

  async function upload(files, status) {
    files = files.filter((f) => !/(^|\/)\.|Thumbs\.db$/.test(f.webkitRelativePath || f.name));
    let n = 0;
    for (const f of files) {
      status.textContent = `Uploading ${++n} of ${files.length}…`;
      try { d.files = (await api.upload(f, f.webkitRelativePath || f.name)).files; }
      catch (e) { status.textContent = e.message; return; }
    }
    status.textContent = files.length ? 'Uploaded' : '';
    fileList();
  }
  async function removeFiles(path) {
    if (!confirm(`Remove ${path} from this client's folder?`)) return;
    try { d.files = (await api.deleteFiles(path)).files; fileList(); } catch (e) { alert(e.message); }
  }

  // ---------- meetings and updates ----------
  const eventsBody = h('div');
  function eventList() {
    const t = today();
    const upcoming = d.events.filter((e) => e.date >= t).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const past = d.events.filter((e) => e.date < t).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    const row = (e, next) => h('li', { class: `ev${next ? ' next' : ''} clickable`, tabindex: '0', role: 'button', onclick: () => eventPanel(e), onkeydown: (k) => k.key === 'Enter' && eventPanel(e) },
      h('div', { class: 'ev-date' }, h('span', {}, fmtDay(e.date, { month: 'short' })), h('strong', {}, fmtDay(e.date, { day: 'numeric' }))),
      h('div', { class: 'sp-main' }, next ? h('span', { class: 'ev-tag' }, 'Next') : null, h('strong', {}, e.title),
        h('span', { class: 'small' }, [e.kind === 'meeting' ? 'Meeting' : e.kind === 'milestone' ? 'Milestone' : 'Update', e.time && to12(e.time)].filter(Boolean).join(' · '))),
      e.link && e.date >= t ? h('a', { class: 'btn sm', href: e.link, target: '_blank', rel: 'noopener', onclick: (k) => k.stopPropagation() }, 'Join') : null);
    eventsBody.replaceChildren(d.events.length ? h('ul', { class: 'sp-list ev-list' }, upcoming.map((e, i) => row(e, i === 0)), past.map((e) => row(e)))
      : h('p', { class: 'muted' }, editable ? 'Add meetings, updates and milestones. Notes are shared with the client.' : 'Meetings and updates will show up here.'));
  }
  eventList();
  const events = card('Meetings and updates', editable ? h('button', { class: 'btn ghost sm', type: 'button', onclick: () => {
    const e = { id: uid(), date: today(), time: '', kind: 'meeting', title: '', link: '', notes: '' };
    eventPanel(e, true);
  } }, 'Add') : null, eventsBody);

  // ---------- action items ----------
  const actionsBody = h('div');
  function actionList() {
    const open = d.actions.filter((a) => !a.done), done = d.actions.filter((a) => a.done);
    const row = (a) => {
      const canTick = editable || a.owner === 'client';
      const box = h('input', { type: 'checkbox', checked: a.done, disabled: !canTick, 'aria-label': `Done: ${a.text}` });
      box.onchange = async () => {
        a.done = box.checked; a.doneAt = a.done ? new Date().toISOString() : '';
        if (editable) { changed(); actionList(); }
        else try { await onToggleAction(a); actionList(); } catch (err) { box.checked = !box.checked; a.done = box.checked; alert(err.message); }
      };
      return h('tr', { class: `act${a.done ? ' done' : ''}` },
        h('td', { class: 'tick' }, box),
        h('td', { class: 'strong act-text' }, a.text),
        h('td', {}, a.owner === 'andrew' ? (editable ? 'You' : 'Andrew') : (editable ? 'Client' : 'Your team')),
        h('td', {}, a.due ? fmtDay(a.due) : '\u2014'),
        editable ? h('td', { class: 'acts' }, h('span', { class: 'sp-acts' },
          h('button', { type: 'button', class: 'link-btn', onclick: () => actionModal(a) }, 'Edit'),
          h('button', { type: 'button', class: 'icon-x', 'aria-label': 'Remove', onclick: () => { d.actions = d.actions.filter((x) => x !== a); changed(); actionList(); } }, '\u00d7'))) : null);
    };
    actionsBody.replaceChildren(table(
      [{ cls: 'tick' }, { label: 'Action item' }, { label: 'Owner' }, { label: 'Due' }, ...(editable ? [{ cls: 'acts' }] : [])],
      [...open.map(row), ...done.map(row)],
      editable ? 'Things you or the client need to do. Clients can tick off their own.' : 'No action items.'));
  }
  function actionModal(a) {
    const isNew = !a;
    const text = h('input', { type: 'text', class: 'sd-field', value: a?.text || '', placeholder: 'Send the logo files', 'aria-label': 'Action item' });
    const due = datePicker(a?.due || '', { placeholder: 'No due date' });
    const owner = h('select', { class: 'sd-field', 'aria-label': 'Who' }, h('option', { value: 'client', selected: a?.owner !== 'andrew' }, 'Client'), h('option', { value: 'andrew', selected: a?.owner === 'andrew' }, 'You'));
    const dlg = sdDialog({
      eyebrow: d.name, title: isNew ? 'New action item' : 'Edit action item',
      body: h('div', {}, h('label', { class: 'sd-label' }, 'What needs doing', text),
        h('div', { class: 'sd-row2' }, h('div', {}, h('span', { class: 'sd-label' }, 'Due'), due.el), h('label', { class: 'sd-label' }, 'Who', owner))),
      primary: { label: isNew ? 'Add' : 'Save', run: () => {
        if (!text.value.trim()) { dlg.err.textContent = 'Describe the action item.'; text.focus(); return false; }
        const next = { text: text.value.trim(), due: due.value, owner: owner.value };
        if (isNew) d.actions.push({ id: uid(), done: false, doneAt: '', ...next }); else Object.assign(a, next);
        changed(); actionList();
      } },
    });
    dlg.classList.add('sd-pop');
    text.focus();
  }
  actionList();
  const actions = block('Action items', editable ? h('button', { class: 'btn ghost sm', type: 'button', onclick: () => actionModal() }, 'Add') : null, actionsBody);

  // ---------- links ----------
  const linksBody = h('div');
  const host = (u) => { try { return new URL(u, location.origin).hostname.replace(/^www\./, ''); } catch { return ''; } };
  function linkList() {
    linksBody.replaceChildren(d.links.length ? h('ul', { class: 'sp-list' }, d.links.map((l) => h('li', {},
      h('div', { class: 'sp-main' }, ext(l.url, l.label || l.url), h('span', { class: 'small' }, host(l.url))),
      editable ? h('span', { class: 'sp-acts' },
        h('button', { type: 'button', class: 'link-btn', onclick: () => linkModal(l) }, 'Edit'),
        h('button', { type: 'button', class: 'icon-x', 'aria-label': 'Remove', onclick: () => { d.links = d.links.filter((x) => x !== l); changed(); linkList(); } }, '×')) : null)))
      : h('p', { class: 'muted' }, editable ? 'Figma files, Google Docs, artifacts and anything else to keep handy.' : 'No links yet.'));
  }
  function linkModal(l) {
    const isNew = !l;
    const label = h('input', { type: 'text', class: 'sd-field', value: l?.label || '', placeholder: 'Figma file, brand guide…', 'aria-label': 'Label' });
    const url = h('input', { type: 'url', class: 'sd-field', value: l?.url || '', placeholder: 'https://…', 'aria-label': 'Address' });
    const dlg = sdDialog({
      eyebrow: d.name, title: isNew ? 'Add a link' : 'Edit link',
      body: h('div', {}, h('label', { class: 'sd-label' }, 'Address', url), h('label', { class: 'sd-label' }, 'Label', label)),
      primary: { label: isNew ? 'Add link' : 'Save', run: () => {
        let u = url.value.trim();
        if (!u) { dlg.err.textContent = 'Paste the link address.'; url.focus(); return false; }
        if (!/^(https?:\/\/|\/)/i.test(u)) u = `https://${u}`;
        const next = { label: label.value.trim(), url: u };
        if (isNew) d.links.push({ id: uid(), ...next }); else Object.assign(l, next);
        changed(); linkList();
      } },
    });
    url.focus();
  }
  linkList();
  const links = card('Links', editable ? h('button', { class: 'btn ghost sm', type: 'button', onclick: () => linkModal() }, 'Add') : null, linksBody);

  // ---------- team (Andrew only) ----------
  let team = null;
  if (editable) {
    const body = h('div');
    const when = (s) => s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
    const draw = () => {
      body.replaceChildren(d.members.length ? h('ul', { class: 'sp-list' }, d.members.map((m) => h('li', {},
        h('div', { class: 'sp-main' }, h('strong', {}, m.name || m.email), h('span', { class: 'small' },
          [m.name ? m.email : '', m.lastSignIn ? `Signed in ${when(m.lastSignIn)}` : m.invitedAt ? `Invited ${when(m.invitedAt)}` : 'Not invited yet'].filter(Boolean).join(' · '))),
        h('span', { class: 'sp-acts' },
          h('button', { type: 'button', class: 'link-btn', onclick: () => inviteModal([m.email]) }, 'Resend'),
          h('button', { type: 'button', class: 'icon-x', 'aria-label': `Remove ${m.email}`, onclick: () => { if (confirm(`Remove ${m.email} from the portal?`)) { d.members = d.members.filter((x) => x !== m); changed(); draw(); } } }, '×')))))
        : h('p', { class: 'muted' }, 'Invite the people on this client\u2019s side. Each one signs in with their own email.'));
    };
    // Same modal as "Send to client" for proposals: email chips and an optional note.
    function inviteModal(initial = []) {
      let btn;
      const chips = emailChips({
        initial,
        labelFor: (e) => d.members.find((m) => m.email === e)?.name || null,
        onChange: (emails) => { if (btn) { btn.querySelector('span').textContent = emails.length > 1 ? `Invite ${emails.length} people` : 'Send invite'; btn.disabled = !emails.length; } },
      });
      const note = h('textarea', { class: 'sd-note', rows: 2, placeholder: 'Add a note to the email (optional)', 'aria-label': 'Note' });
      chips.input.id = 'spInviteTo';
      const dlg = sdDialog({
        eyebrow: 'Invite to the portal', title: d.name || 'Client portal', err: chips.err,
        body: h('div', {},
          h('label', { class: 'sd-label', for: 'spInviteTo' }, 'To'), chips.el,
          h('p', { class: 'sd-hint' }, 'They get an email with a sign-in link. After that they sign in with their email, no password.'),
          note),
        primary: { label: 'Send invite', icon: 'send', busy: 'Sending…', run: async () => {
          if (!chips.flush()) return false;
          if (!chips.emails.length) { chips.err.textContent = 'Add at least one email address.'; chips.input.focus(); return false; }
          for (const e of chips.emails) if (!d.members.some((m) => m.email === e)) d.members.push({ email: e, name: '' });
          draw();
          d.members = (await api.invite([...chips.emails], note.value.trim())).members;
          draw();
        } },
      });
      btn = dlg.primary;
      btn.querySelector('span').textContent = chips.emails.length > 1 ? `Invite ${chips.emails.length} people` : 'Send invite';
      btn.disabled = !chips.emails.length;
      chips.input.focus();
    }
    draw();
    team = card('Team', h('button', { class: 'btn ghost sm', type: 'button', onclick: () => inviteModal() }, 'Invite'), body);
  }

  // ---------- panels ----------
  function sheet(title, body, foot) {
    const dlg = h('dialog', { class: 'sp-sheet' },
      h('div', { class: 'sp-sheet-head' }, h('h2', {}, title), h('button', { type: 'button', class: 'icon-x lg', 'aria-label': 'Close', onclick: () => dlg.close() }, '×')),
      h('div', { class: 'sp-sheet-body' }, body), foot ? h('div', { class: 'sp-sheet-foot' }, foot) : null);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    return dlg;
  }

  function phasePanel(p) {
    if (!editable) {
      return sheet(p.name, h('div', { class: 'sp-stack' },
        h('div', { class: 'sp-meta' }, pill(STATUS[p.status] || 'Planned', tone[p.status]), h('span', {}, `${longDate(p.start)} – ${longDate(p.end)}`)),
        p.summary ? richView(p.summary) : h('p', { class: 'muted' }, 'Details about this phase will show up here.'),
        p.links?.length ? h('div', {}, h('h3', {}, 'Deliverables and links'), h('ul', { class: 'sp-list' }, p.links.map((l) => h('li', {}, ext(l.url, l.label || l.url))))) : null));
    }
    const name = h('input', { type: 'text', value: p.name, 'aria-label': 'Phase name', class: 'sp-title-input' });
    const start = datePicker(p.start, { placeholder: 'Start' }), end = datePicker(p.end, { placeholder: 'End' });
    const status = h('select', {}, Object.entries(STATUS).map(([k, v]) => h('option', { value: k, selected: (p.status || 'planned') === k }, v)));
    const editor = richText({ html: p.summary, placeholder: 'What happens in this phase, what was done, and where to find it. Paste a summary or links here.', onInput: (v) => { p.summary = v; } });
    const linksUl = h('ul', { class: 'sp-list' });
    const drawLinks = () => linksUl.replaceChildren(...(p.links || []).map((l) => h('li', {}, h('div', { class: 'sp-main' }, ext(l.url, l.label || l.url)),
      h('button', { type: 'button', class: 'icon-x', 'aria-label': 'Remove', onclick: () => { p.links = p.links.filter((x) => x !== l); drawLinks(); } }, '×'))));
    drawLinks();
    const ll = h('input', { type: 'text', placeholder: 'Label (Figma file, final deck…)' }), lu = h('input', { type: 'url', placeholder: 'https://…' });
    const addLink = h('form', { class: 'sp-add', onsubmit: (e) => {
      e.preventDefault();
      let u = lu.value.trim(); if (!u) return;
      if (!/^(https?:\/\/|\/)/i.test(u)) u = `https://${u}`;
      (p.links ||= []).push({ id: uid(), label: ll.value.trim(), url: u }); ll.value = lu.value = ''; drawLinks();
    } }, ll, lu, h('button', { class: 'btn sm' }, 'Add'));
    const dlg = sheet('Phase', h('div', { class: 'sp-stack' },
      name,
      h('div', { class: 'sp-row3' }, h('div', { class: 'f' }, 'Starts', start.el), h('div', { class: 'f' }, 'Ends', end.el), h('label', { class: 'f' }, 'Status', status)),
      h('div', {}, h('h3', {}, 'Summary'), editor),
      h('div', {}, h('h3', {}, 'Deliverables and links'), linksUl, addLink)),
      [h('button', { type: 'button', class: 'link-btn danger', onclick: () => { if (confirm(`Delete "${p.name}"?`)) { d.phases.splice(d.phases.indexOf(p), 1); dlg.close(); } } }, 'Delete phase'),
       h('span', { class: 'spacer' }), h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, 'Done')]);
    dlg.addEventListener('close', () => {
      p.name = name.value.trim() || 'Untitled phase';
      if (start.value) p.start = start.value;
      p.end = end.value && end.value >= p.start ? end.value : p.start;
      p.status = status.value;
      g.update(d.phases); phaseList(); changed();
    });
    setTimeout(() => { if (p.name === 'New phase') name.select(); }, 30);
  }

  function eventPanel(e, isNew) {
    if (!editable) {
      return sheet(e.title, h('div', { class: 'sp-stack' },
        h('div', { class: 'sp-meta' }, h('span', {}, longDate(e.date) + (e.time ? ` · ${to12(e.time)}` : ''))),
        e.link ? h('p', {}, ext(e.link, e.date >= today() ? 'Join the meeting' : 'Meeting link')) : null,
        e.notes ? richView(e.notes) : h('p', { class: 'muted' }, e.date >= today() ? 'Notes will be added after the meeting.' : 'No notes for this one.')));
    }
    const title = h('input', { type: 'text', value: e.title, placeholder: 'Kickoff call, design review…', class: 'sp-title-input', 'aria-label': 'Title' });
    const date = datePicker(e.date, { placeholder: 'Date' }), time = timePicker(e.time, { placeholder: 'Time' });
    const kind = h('select', {}, [['meeting', 'Meeting'], ['update', 'Update'], ['milestone', 'Milestone']].map(([k, v]) => h('option', { value: k, selected: e.kind === k }, v)));
    const link = h('input', { type: 'url', value: e.link, placeholder: 'Google Meet or other video link' });
    const notes = richText({ html: e.notes, placeholder: 'What we discussed, decisions, what\u2019s next…', onInput: (v) => { e.notes = v; } });
    let removed = false;
    const dlg = sheet(isNew ? 'New meeting or update' : 'Meeting or update', h('div', { class: 'sp-stack' },
      title,
      h('div', { class: 'sp-row3' }, h('div', { class: 'f' }, 'Date', date.el), h('div', { class: 'f' }, 'Time', time.el), h('label', { class: 'f' }, 'Type', kind)),
      h('label', { class: 'f' }, 'Video link', link),
      h('div', {}, h('h3', {}, 'Notes'), notes)),
      [isNew ? null : h('button', { type: 'button', class: 'link-btn danger', onclick: () => { removed = true; d.events = d.events.filter((x) => x !== e); dlg.close(); } }, 'Delete'),
       h('span', { class: 'spacer' }), h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, isNew ? 'Add' : 'Done')]);
    dlg.addEventListener('close', () => {
      if (!removed) {
        Object.assign(e, { title: title.value.trim(), date: date.value || e.date, time: time.value, kind: kind.value, link: link.value.trim() });
        if (e.link && !/^https?:\/\//i.test(e.link)) e.link = `https://${e.link}`;
        if (isNew && e.title) d.events.push(e);
      }
      eventList(); changed();
    });
  }

  async function importPhases(props) {
    const p = props.find((x) => x.status === 'accepted') || props[0];
    const label = props.length > 1 ? `from "${p.title}"` : '';
    if (d.phases.length && !confirm(`Replace the current timeline with the phases ${label || 'from the proposal'}?`)) return;
    try {
      const out = await api.importPhases(p.id);
      d.phases.splice(0, d.phases.length, ...out.phases);
      g.update(d.phases); phaseList(); changed();
    } catch (e) { alert(e.message); }
  }

  const el = h('div', { class: 'space' },
    h('div', { class: 'sp-top' }, timeline),
    h('div', { class: 'sp-main-col' }, phases, actions, filesCard),
    h('aside', { class: 'sp-side' }, events, documents, links, team));
  return { el };
}

const to12 = (t) => { const [hh, mm] = t.split(':').map(Number); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`; };
