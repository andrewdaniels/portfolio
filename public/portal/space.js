// A client's project space: timeline on top, documents, phases and files on the left, and meetings,
// action items, links (and, for Andrew, the team) on the right. The dashboard renders it editable;
// the client portal renders it read only, except that clients can tick off their own action items.
//
//   projectSpace({ data, editable, onSave(data), onToggleAction(action), api })
import { h } from '/sign/esign.js';
import { datePicker, timePicker } from '/sign/admin/datepicker.js';
import { gantt, shortRange, longDate, today } from '/portal/gantt.js';
import { richText, richView } from '/portal/richtext.js';

const uid = () => Math.random().toString(16).slice(2, 11).padEnd(9, '0') + Date.now().toString(16).slice(-9);
const STATUS = { planned: 'Planned', active: 'In progress', done: 'Done' };
const tone = { planned: 'neutral', active: 'info', done: 'ok' };
const pill = (label, t = 'neutral') => h('span', { class: `pill t-${t}` }, h('i', { 'aria-hidden': 'true' }), label);
const fmtDay = (s, o = { month: 'short', day: 'numeric' }) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const card = (title, extra, ...body) => h('section', { class: 'sp-card' }, h('div', { class: 'sp-head' }, h('h2', {}, title), extra || null), ...body);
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
  const timeline = card('Timeline', importBtn, g.el);

  // ---------- documents ----------
  const docLabel = (x) => x.kind === 'proposal'
    ? (x.status === 'accepted' ? pill('Accepted', 'ok') : x.status === 'sent' ? pill('Awaiting review', 'info') : pill('Draft', 'neutral'))
    : (x.status === 'completed' ? pill('Signed', 'ok') : x.status === 'draft' ? pill('Needs countersignature', 'warn') : pill('Awaiting signature', 'info'));
  const documents = card('Documents', null, d.documents.length
    ? h('ul', { class: 'sp-list' }, d.documents.map((x) => h('li', {},
        h('div', { class: 'sp-main' }, h('strong', {}, x.title), h('span', { class: 'small' }, `${x.kind === 'proposal' ? 'Proposal' : 'Agreement'} · ${fmtDay(String(x.at).slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}`)),
        docLabel(x),
        h('span', { class: 'sp-acts' }, ext(x.url, x.kind === 'proposal' ? 'Open' : x.status === 'completed' ? 'View' : 'Review and sign'), x.pdf && x.status === 'completed' ? ext(x.pdf, 'PDF') : null))))
    : h('p', { class: 'muted' }, 'Proposals and agreements will show up here.'));

  // ---------- phases ----------
  const phaseUl = h('ul', { class: 'sp-list' });
  function phaseList() {
    const list = [...d.phases].sort((a, b) => a.start.localeCompare(b.start));
    phaseUl.replaceChildren(...(list.length ? list.map((p) => h('li', { class: 'clickable', tabindex: '0', role: 'button', onclick: () => phasePanel(p), onkeydown: (e) => e.key === 'Enter' && phasePanel(p) },
      h('div', { class: 'sp-main' }, h('strong', {}, p.name), h('span', { class: 'small' }, shortRange(p) + (p.links?.length ? ` · ${p.links.length} link${p.links.length > 1 ? 's' : ''}` : ''))),
      pill(STATUS[p.status] || 'Planned', tone[p.status]), h('span', { class: 'go', 'aria-hidden': 'true' }, '›')))
      : [h('li', { class: 'muted' }, editable ? 'Click a day in the timeline to add the first phase.' : 'No phases yet.')]));
  }
  phaseList();
  const phases = card('Phases', null, phaseUl);

  // ---------- files and presentations ----------
  const filesBody = h('div');
  function fileList() {
    const groups = new Map();
    for (const f of d.files) { const top = f.path.includes('/') ? f.path.split('/')[0] : ''; (groups.get(top) || groups.set(top, []).get(top)).push(f); }
    const rows = [];
    for (const [folder, files] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (folder) {
        const index = files.find((f) => f.path === `${folder}/index.html`);
        const size = files.reduce((n, f) => n + f.size, 0);
        rows.push(h('li', {},
          h('div', { class: 'sp-main' }, h('strong', {}, folder.replace(/[-_]+/g, ' ')), h('span', { class: 'small' }, `${index ? 'Presentation' : 'Folder'} · ${files.length} ${files.length === 1 ? 'file' : 'files'} · ${kb(size)}`)),
          h('span', { class: 'sp-acts' }, index ? ext(index.url.replace(/index\.html$/, ''), 'Open') : null,
            editable ? h('button', { type: 'button', class: 'link-btn danger', onclick: () => removeFiles(folder) }, 'Remove') : null)));
      } else for (const f of files) rows.push(h('li', {},
        h('div', { class: 'sp-main' }, h('strong', {}, f.path), h('span', { class: 'small' }, kb(f.size))),
        h('span', { class: 'sp-acts' }, ext(f.url, 'Open'), editable ? h('button', { type: 'button', class: 'link-btn danger', onclick: () => removeFiles(f.path) }, 'Remove') : null)));
    }
    filesBody.replaceChildren(rows.length ? h('ul', { class: 'sp-list' }, rows)
      : h('p', { class: 'muted' }, editable ? 'Upload a presentation folder (with an index.html) or single files. Only this client\u2019s team can open them.' : 'Presentations and files will show up here.'));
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
  const filesCard = card('Presentations and files', uploadBar, filesBody);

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
      const box = h('input', { type: 'checkbox', checked: a.done, disabled: !canTick, 'aria-label': a.text });
      box.onchange = async () => {
        a.done = box.checked; a.doneAt = a.done ? new Date().toISOString() : '';
        if (editable) { changed(); actionList(); }
        else try { await onToggleAction(a); actionList(); } catch (err) { box.checked = !box.checked; a.done = box.checked; alert(err.message); }
      };
      return h('li', { class: `act${a.done ? ' done' : ''}` }, h('label', { class: 'act-check' }, box,
        h('span', { class: 'sp-main' }, h('span', { class: 'act-text' }, a.text),
          h('span', { class: 'small' }, [a.owner === 'andrew' ? (editable ? 'You' : d.owner || 'Andrew') : (editable ? 'Client' : 'Your team'), a.due && `Due ${fmtDay(a.due)}`].filter(Boolean).join(' · ')))),
        editable ? h('button', { type: 'button', class: 'icon-x', 'aria-label': 'Remove', onclick: () => { d.actions = d.actions.filter((x) => x !== a); changed(); actionList(); } }, '×') : null);
    };
    actionsBody.replaceChildren(
      d.actions.length ? h('ul', { class: 'sp-list acts' }, open.map(row), done.map(row)) : h('p', { class: 'muted' }, 'No action items.'),
      ...(editable ? [addAction()] : []));
  }
  function addAction() {
    const text = h('input', { type: 'text', placeholder: 'Add an action item', 'aria-label': 'New action item' });
    const due = datePicker('', { placeholder: 'Due date' });
    const owner = h('select', { 'aria-label': 'Who' }, h('option', { value: 'client' }, 'Client'), h('option', { value: 'andrew' }, 'You'));
    return h('form', { class: 'sp-add', onsubmit: (e) => {
      e.preventDefault();
      if (!text.value.trim()) return;
      d.actions.push({ id: uid(), text: text.value.trim(), due: due.value, owner: owner.value, done: false });
      changed(); actionList();
      setTimeout(() => actionsBody.querySelector('.sp-add input')?.focus());
    } }, text, due.el, owner, h('button', { class: 'btn sm' }, 'Add'));
  }
  actionList();
  const actions = card('Action items', null, actionsBody);

  // ---------- links ----------
  const linksBody = h('div');
  function linkList() {
    const host = (u) => { try { return new URL(u, location.origin).hostname.replace(/^www\./, ''); } catch { return ''; } };
    linksBody.replaceChildren(
      d.links.length ? h('ul', { class: 'sp-list' }, d.links.map((l) => h('li', {},
        h('div', { class: 'sp-main' }, ext(l.url, l.label || l.url), h('span', { class: 'small' }, host(l.url))),
        editable ? h('button', { type: 'button', class: 'icon-x', 'aria-label': 'Remove', onclick: () => { d.links = d.links.filter((x) => x !== l); changed(); linkList(); } }, '×') : null)))
        : h('p', { class: 'muted' }, editable ? 'Figma files, Google Docs, artifacts and anything else to keep handy.' : 'No links yet.'),
      editable ? (() => {
        const label = h('input', { type: 'text', placeholder: 'Label', 'aria-label': 'Link label' });
        const url = h('input', { type: 'url', placeholder: 'https://…', 'aria-label': 'Link address' });
        return h('form', { class: 'sp-add', onsubmit: (e) => {
          e.preventDefault();
          let u = url.value.trim();
          if (!u) return;
          if (!/^(https?:\/\/|\/)/i.test(u)) u = `https://${u}`;
          d.links.push({ id: uid(), label: label.value.trim(), url: u });
          changed(); linkList();
        } }, label, url, h('button', { class: 'btn sm' }, 'Add'));
      })() : '');
  }
  linkList();
  const links = card('Links', null, linksBody);

  // ---------- team (Andrew only) ----------
  let team = null;
  if (editable) {
    const body = h('div');
    const draw = () => {
      const when = (s) => s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
      body.replaceChildren(
        d.members.length ? h('ul', { class: 'sp-list' }, d.members.map((m) => h('li', {},
          h('div', { class: 'sp-main' }, h('strong', {}, m.name || m.email), h('span', { class: 'small' },
            [m.name ? m.email : '', m.lastSignIn ? `Signed in ${when(m.lastSignIn)}` : m.invitedAt ? `Invited ${when(m.invitedAt)}` : 'Not invited yet'].filter(Boolean).join(' · '))),
          h('span', { class: 'sp-acts' },
            h('button', { type: 'button', class: 'link-btn', onclick: async (e) => { e.target.disabled = true; try { d.members = (await api.invite([m.email])).members; draw(); } catch (err) { alert(err.message); e.target.disabled = false; } } }, m.invitedAt ? 'Resend invite' : 'Invite'),
            h('button', { type: 'button', class: 'icon-x', 'aria-label': `Remove ${m.email}`, onclick: () => { d.members = d.members.filter((x) => x !== m); changed(); draw(); } }, '×')))))
          : h('p', { class: 'muted' }, 'Add the people on this client\u2019s side. Each one signs in with their own email.'),
        (() => {
          const name = h('input', { type: 'text', placeholder: 'Name', 'aria-label': 'Name' });
          const email = h('input', { type: 'email', placeholder: 'name@company.com', 'aria-label': 'Email', required: true });
          return h('form', { class: 'sp-add', onsubmit: (e) => {
            e.preventDefault();
            const em = email.value.trim().toLowerCase();
            if (!em || d.members.some((m) => m.email === em)) return;
            d.members.push({ email: em, name: name.value.trim() });
            changed(); draw();
          } }, name, email, h('button', { class: 'btn sm' }, 'Add'));
        })());
    };
    draw();
    team = card('Team', h('span', { class: 'small' }, 'Magic-link sign-in'), body);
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
    h('div', { class: 'sp-main-col' }, documents, phases, filesCard),
    h('aside', { class: 'sp-side' }, events, actions, links, team));
  return { el };
}

const to12 = (t) => { const [hh, mm] = t.split(':').map(Number); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`; };
