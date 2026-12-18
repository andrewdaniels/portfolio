// A client's project space, laid out like the Figma "Client page" design:
//   header (name, meta line, actions, avatars) · full-width timeline ·
//   one work card with tabs (Phases, Action items, Files) · a sidebar card (Meetings and updates, Team).
// On phones the header actions move into a "More" bottom sheet and Events and Team join the tabs.
// The dashboard renders it editable; the client portal renders it read only, except that clients can
// tick off their own action items.
//
//   projectSpace({ data, editable, title, menu, onSave(data), onToggleAction(action), api })
//     title: element(s) for the name (an input on the dashboard, a heading in the portal)
//     menu:  extra items for the More sheet: [{ icon, label, href | onclick }]
import { h } from '/sign/esign.js';
import { icon } from '/sign/admin/icons.js';
import { datePicker, timePicker } from '/sign/admin/datepicker.js';
import { emailChips, sdDialog } from '/sign/admin/send-dialog.js';
import { gantt, shortRange, longDate, today, add as addDays } from '/portal/gantt.js';
import { richText, richView } from '/portal/richtext.js';

const clean = (k) => k.flat(Infinity).filter((x) => x != null && x !== false && x !== '');
const fill = (el, ...k) => el.replaceChildren(...clean(k));
const add = (el, ...k) => el.append(...clean(k));

const uid = () => Math.random().toString(16).slice(2, 11).padEnd(9, '0') + Date.now().toString(16).slice(-9);
const STATUS = { planned: 'Planned', active: 'In progress', done: 'Done' };
const tone = { planned: 'neutral', active: 'info', done: 'ok' };
const pill = (label, t = 'neutral') => h('span', { class: `pill t-${t}` }, h('i', { 'aria-hidden': 'true' }), label);
const fmtDay = (s, o = { month: 'short', day: 'numeric' }) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const ext = (url, label, cls) => h('a', { href: url, target: '_blank', rel: 'noopener', class: cls }, label);
const kb = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const dayCount = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
const initials = (m) => (m.name || m.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const MOBILE = matchMedia('(max-width: 760px)');

/** Portal button: style primary | secondary | neutral | ghost, size '' | 'sm'. */
export function pbtn(label, { style = 'neutral', size = 'sm', lead, trail, onclick, href, type = 'button', cls = '', title } = {}) {
  const kids = [lead ? icon(lead, size === 'sm' ? 16 : 18) : null, label ? h('span', {}, label) : null, trail ? icon(trail, size === 'sm' ? 16 : 18) : null];
  const c = `pb pb-${style}${size ? ` pb-${size}` : ''}${label ? '' : ' pb-icon'}${cls ? ` ${cls}` : ''}`;
  return href ? h('a', { class: c, href, title, 'aria-label': label ? undefined : title }, kids) : h('button', { class: c, type, onclick, title, 'aria-label': label ? undefined : title }, kids);
}

const table = (cols, rows, opts = {}) => h('div', { class: 'sp-table-scroll' }, h('table', { class: `sp-table${opts.cls ? ` ${opts.cls}` : ''}` },
  h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: c.cls || '', scope: 'col' }, c.label || '')))),
  h('tbody', {}, rows)));

export function projectSpace({ data, editable = false, title = null, status = null, menu = [], onSave = () => {}, onToggleAction, api }) {
  const d = data;
  d.phases ||= []; d.events ||= []; d.actions ||= []; d.links ||= []; d.members ||= []; d.files ||= []; d.documents ||= [];
  const changed = () => onSave(d);

  // ---------- tabs ----------
  const panes = {};
  const tabsDef = [['phases', 'Phases'], ['actions', 'Action items'], ['files', 'Files'], ['events', 'Events', true], ['team', 'Team', true]];
  let current = 'phases';
  const seg = h('div', { class: 'seg', role: 'tablist' });
  const tools = h('div', { class: 'sp-work-tools' });
  const toolsFor = {};
  const counts = () => ({
    phases: d.phases.length, actions: d.actions.filter((a) => !a.done).length,
    files: d.documents.length + d.links.length + new Set(d.phases.flatMap((p) => (p.links || []).map((l) => l.url)).filter((u) => u && !d.links.some((l) => l.url === u))).size + fileRows().length, events: d.events.length, team: d.members.length,
  });
  function drawTabs() {
    const n = counts();
    fill(seg, ...tabsDef.filter(([k]) => k !== 'team' || editable || d.members.length).map(([k, label, mobileOnly]) => h('button', {
      type: 'button', role: 'tab', class: `${current === k ? 'on' : ''}${mobileOnly ? ' m-only' : ''}`, 'aria-selected': String(current === k),
      onclick: () => show(k),
    }, h('span', {}, label), h('span', { class: 'ct' }, String(n[k])))));
  }
  function show(k) {
    if (!MOBILE.matches && (k === 'events' || k === 'team')) k = 'phases';
    current = k;
    for (const [key, el] of Object.entries(panes)) el.hidden = key !== k;
    fill(tools, ...(toolsFor[k] ? [toolsFor[k]] : []));
    drawTabs();
  }

  // ---------- inline add / edit rows ----------
  // A table row of inputs with Cancel and a primary Save. Enter or Cmd/Ctrl+Enter saves, Esc cancels.
  function editRow(cells, { save, cancel, colspan = 1, saveLabel = 'Save' }) {
    const err = h('span', { class: 'ir-err', role: 'alert' });
    const tr = h('tr', { class: 'ir' }, cells,
      h('td', { class: 'ir-acts', colspan: String(colspan) }, h('span', { class: 'ir-btns' }, err,
        pbtn('Cancel', { style: 'ghost', onclick: () => cancel() }),
        pbtn(saveLabel, { style: 'primary', lead: 'check', onclick: () => trySave() }))));
    function trySave() { const msg = save(); if (typeof msg === 'string') err.textContent = msg; }
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); cancel(); }
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || (e.target.tagName === 'INPUT' && e.target.type !== 'button'))) { e.preventDefault(); trySave(); }
    });
    return tr;
  }
  const addCta = (label, cols, onclick) => h('tr', { class: 'add-cta' }, h('td', { colspan: String(cols) }, pbtn(label, { style: 'ghost', lead: 'plus', onclick })));
  const input = (attrs) => h('input', { class: 'ir-input', type: 'text', ...attrs });

  // ---------- timeline ----------
  const g = gantt({ phases: d.phases, events: () => d.events, onOpenEvent: (e) => eventPanel(e), editable, onChange: (list) => { d.phases = list; phaseList(); changed(); }, onOpen: (p) => phasePanel(p) });
  const timeline = h('section', { class: 'sp-timeline' }, h('div', { class: 'sp-sec-head' }, h('h2', {}, 'Timeline')), g.el);

  // ---------- phases ----------
  const phasesPane = h('div', { class: 'sp-pane' });
  let addingPhase = false;
  function phaseList() {
    const list = [...d.phases].sort((a, b) => a.start.localeCompare(b.start));
    const rows = list.map((p) => {
      const days = dayCount(p.start, p.end);
      return h('tr', { class: 'clickable', tabindex: '0', onclick: () => phasePanel(p), onkeydown: (e) => e.key === 'Enter' && phasePanel(p) },
        h('td', { class: 'strong' }, h('span', { class: 'cell-main' }, p.name), h('span', { class: 'cell-sub' }, `${shortRange(p)} · ${plural(days, 'day')}`)),
        h('td', { class: 'hide-m' }, shortRange(p)),
        h('td', { class: 'num hide-m' }, plural(days, 'day')),
        h('td', { class: 'num hide-m' }, p.links?.length ? String(p.links.length) : '\u2014'),
        h('td', {}, pill(STATUS[p.status] || 'Planned', tone[p.status])),
        h('td', { class: 'go', 'aria-hidden': 'true' }, icon('chevron', 16)));
    });
    if (!list.length && !addingPhase) rows.push(h('tr', { class: 'empty' }, h('td', { colspan: '6' }, editable ? 'No phases yet. Add the first one, or import them from a proposal.' : 'The timeline will appear here once the project is scheduled.')));
    if (editable) rows.push(addingPhase ? phaseEditRow() : addCta('Add phase', 6, () => { addingPhase = true; phaseList(); }));
    fill(phasesPane, table(
      [{ label: 'Phase' }, { label: 'Dates', cls: 'hide-m w-dates' }, { label: 'Length', cls: 'num hide-m w-len' }, { label: 'Deliverables', cls: 'num hide-m w-num' }, { label: 'Status', cls: 'w-status' }, { cls: 'go' }],
      rows, { cls: 'phases' }));
    if (addingPhase) phasesPane.querySelector('.ir-input')?.focus();
    drawTabs();
  }
  function phaseEditRow() {
    const last = [...d.phases].sort((a, b) => b.end.localeCompare(a.end))[0];
    const s0 = last ? addDays(last.end, 1) : today();
    const name = input({ placeholder: 'Phase name', 'aria-label': 'Phase name' });
    const start = datePicker(s0, { placeholder: 'Start' }), end = datePicker(addDays(s0, 9), { placeholder: 'End' });
    const len = h('span', { class: 'ir-len' });
    const upd = () => { const t = start.value && end.value && end.value >= start.value ? plural(dayCount(start.value, end.value), 'day') : ''; if (len.textContent !== t) len.textContent = t; };
    const box = h('div', { class: 'ir-dates' }, start.el, h('span', { class: 'ir-dash' }, '\u2013'), end.el, len);
    box.addEventListener('click', () => setTimeout(upd, 0)); box.addEventListener('keyup', upd);
    new MutationObserver(upd).observe(box, { subtree: true, characterData: true, childList: true });
    upd();
    const close = () => { addingPhase = false; phaseList(); };
    return editRow([h('td', {}, name), h('td', { colspan: '2', class: 'ir-dates-cell' }, box)], {
      colspan: 3,
      cancel: close,
      save: () => {
        if (!name.value.trim()) { name.focus(); return 'Name the phase.'; }
        if (!start.value || !end.value) return 'Pick the dates.';
        if (end.value < start.value) return 'The end is before the start.';
        d.phases.push({ id: uid(), name: name.value.trim(), start: start.value, end: end.value, status: 'planned', summary: '', links: [] });
        g.update(d.phases); close(); changed();
      },
    });
  }
  function startAddPhase() { show('phases'); addingPhase = true; phaseList(); phasesPane.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }

  // ---------- action items ----------
  const actionsPane = h('div', { class: 'sp-pane', hidden: true });
  let editingAction = null; // an action, or 'new'
  function actionList() {
    const open = d.actions.filter((a) => !a.done), done = d.actions.filter((a) => a.done);
    const who = (o) => o === 'andrew' ? (editable ? 'You' : 'Andrew') : (editable ? 'Client' : 'Your team');
    const row = (a) => {
      if (editingAction === a) return actionEditRow(a);
      const canTick = editable || a.owner === 'client';
      const box = h('input', { type: 'checkbox', checked: a.done, disabled: !canTick, 'aria-label': `Done: ${a.text}` });
      box.onchange = async () => {
        a.done = box.checked; a.doneAt = a.done ? new Date().toISOString() : '';
        if (editable) { changed(); actionList(); }
        else try { await onToggleAction(a); actionList(); } catch (err) { box.checked = !box.checked; a.done = box.checked; alert(err.message); }
      };
      return h('tr', { class: `act${a.done ? ' done' : ''}` },
        h('td', { class: 'tick' }, box),
        h('td', { class: 'strong act-text' }, h('span', { class: 'cell-main' }, a.text), h('span', { class: 'cell-sub' }, [who(a.owner), a.due ? `Due ${fmtDay(a.due)}` : '', a.eventId ? d.events.find((x) => x.id === a.eventId)?.title : ''].filter(Boolean).join(' · '))),
        h('td', { class: 'hide-m' }, who(a.owner)),
        h('td', { class: 'hide-m' }, a.due ? fmtDay(a.due) : '\u2014'),
        editable ? h('td', { class: 'acts' }, h('span', { class: 'sp-acts' },
          h('button', { type: 'button', class: 'link-btn', onclick: () => { editingAction = a; actionList(); } }, 'Edit'),
          h('button', { type: 'button', class: 'icon-x', 'aria-label': `Remove ${a.text}`, onclick: () => { d.actions = d.actions.filter((x) => x !== a); changed(); actionList(); } }, icon('x', 16)))) : null);
    };
    const cols = editable ? 5 : 4;
    const rows = [...open.map(row), ...done.map(row)];
    if (!d.actions.length && editingAction !== 'new') rows.push(h('tr', { class: 'empty' }, h('td', { colspan: String(cols) }, editable ? 'Things you or the client need to do. Clients can tick off their own.' : 'No action items.')));
    if (editable) rows.push(editingAction === 'new' ? actionEditRow() : addCta('Add action item', cols, () => { editingAction = 'new'; actionList(); }));
    fill(actionsPane, table(
      [{ cls: 'tick' }, { label: 'Action item' }, { label: 'Owner', cls: 'hide-m w-owner' }, { label: 'Due', cls: 'hide-m w-due' }, ...(editable ? [{ cls: 'acts w-acts' }] : [])],
      rows, { cls: 'actions' }));
    if (editingAction) actionsPane.querySelector('.ir-input')?.focus();
    drawTabs();
  }
  function actionEditRow(a) {
    const text = input({ placeholder: 'What needs to happen?', value: a?.text || '', 'aria-label': 'Action item' });
    const owner = h('select', { class: 'ir-input ir-select', 'aria-label': 'Owner' },
      h('option', { value: 'client', selected: a?.owner !== 'andrew' }, 'Client'), h('option', { value: 'andrew', selected: a?.owner === 'andrew' }, 'You'));
    const due = datePicker(a?.due || '', { placeholder: 'Due' });
    const close = () => { editingAction = null; actionList(); };
    return editRow([h('td', { class: 'tick' }, h('input', { type: 'checkbox', disabled: true, checked: !!a?.done, class: 'ir-ghost-box', 'aria-hidden': 'true', tabindex: '-1' })),
      h('td', {}, text), h('td', { class: 'ir-owner' }, owner), h('td', { class: 'ir-due' }, due.el)], {
      cancel: close,
      save: () => {
        if (!text.value.trim()) { text.focus(); return 'Describe the action item.'; }
        const next = { text: text.value.trim(), owner: owner.value, due: due.value };
        if (a) Object.assign(a, next); else d.actions.push({ id: uid(), done: false, doneAt: '', ...next });
        close(); changed();
      },
    });
  }

  // ---------- files: documents, links and uploaded files in one list ----------
  const filesPane = h('div', { class: 'sp-pane', hidden: true });
  let fileFilter = 'all', sortDir = 1, addingLink = null; // addingLink: a link, or 'new'
  const host = (u) => { try { return new URL(u, location.origin).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const docLabel = (x) => x.kind === 'proposal'
    ? (x.status === 'accepted' ? pill('Accepted', 'ok') : x.status === 'sent' ? pill('Awaiting review', 'info') : pill('Draft', 'neutral'))
    : (x.status === 'completed' ? pill('Signed', 'ok') : x.status === 'draft' ? pill('Needs countersignature', 'warn') : pill('Awaiting signature', 'info'));
  function fileRows() {
    const groups = new Map();
    for (const f of d.files) { const top = f.path.includes('/') ? f.path.split('/')[0] : ''; (groups.get(top) || groups.set(top, []).get(top)).push(f); }
    const when = (f) => f?.uploadedAt ? fmtDay(f.uploadedAt.slice(0, 10)) : '';
    const latest = (files) => files.reduce((m, f) => (f.uploadedAt > (m?.uploadedAt || '') ? f : m), null);
    const out = [];
    for (const [folder, files] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (folder) {
        const index = files.find((f) => f.path === `${folder}/index.html`);
        out.push({ name: folder.replace(/[-_]+/g, ' '), ic: index ? 'monitor' : 'folder', cover: files.some((f) => f.path === `${folder}/_cover.png`), url: index ? index.url.replace(/index\.html$/, '') : null,
          type: index ? 'Presentation' : `Folder \u00b7 ${plural(files.length, 'file')}`, size: kb(files.reduce((n, f) => n + f.size, 0)), at: when(latest(files)), path: folder });
      } else for (const f of files) out.push({ name: f.path, ic: 'file', url: f.url, type: (f.path.split('.').pop() || 'File').toUpperCase(), size: kb(f.size), at: when(f), path: f.path });
    }
    return out;
  }
  function fileList() {
    const docs = d.documents.map((x) => ({ group: 'documents', sortKey: `1${x.kind}`, el: h('tr', {},
      h('td', { class: 'strong' }, h('span', { class: 'name-cell' }, icon('file', 18), ext(x.url, x.title, 'cell-main'), docLabel(x)),
        h('span', { class: 'cell-sub' }, x.kind === 'proposal' ? 'Proposal' : 'Agreement')),
      h('td', { class: 'hide-m' }, x.kind === 'proposal' ? 'Proposal' : 'Agreement'),
      h('td', { class: 'num hide-m' }, '\u2014'),
      h('td', { class: 'hide-m' }, x.at ? fmtDay(String(x.at).slice(0, 10)) : ''),
      h('td', { class: 'acts' }, h('span', { class: 'sp-acts' }, x.pdf && x.status === 'completed' ? ext(x.pdf, 'PDF') : null, ext(x.url, 'View')))) }));
    const links = d.links.map((l) => ({ group: 'links', sortKey: '2', el: addingLink === l ? linkEditRow(l) : h('tr', {},
      h('td', { class: 'strong' }, h('span', { class: 'name-cell' }, icon('link', 18), ext(l.url, l.label || host(l.url) || l.url, 'cell-main'), h('span', { class: 'faint hide-m' }, host(l.url))),
        h('span', { class: 'cell-sub' }, host(l.url))),
      h('td', { class: 'hide-m' }, 'Link'),
      h('td', { class: 'num hide-m' }, '\u2014'),
      h('td', { class: 'hide-m' }, l.addedAt ? fmtDay(l.addedAt.slice(0, 10)) : ''),
      h('td', { class: 'acts' }, h('span', { class: 'sp-acts' }, ext(l.url, 'Open'),
        editable ? h('button', { type: 'button', class: 'link-btn', onclick: () => { addingLink = l; fileList(); } }, 'Edit') : null,
        editable ? h('button', { type: 'button', class: 'icon-x', 'aria-label': `Remove ${l.label || l.url}`, onclick: () => { d.links = d.links.filter((x) => x !== l); changed(); fileList(); } }, icon('x', 16)) : null))) }));
    // Links added to a phase show here too, so they don't need adding twice. Edit them in their phase.
    const seen = new Set(d.links.map((l) => l.url));
    const phaseLinks = d.phases.flatMap((p) => (p.links || []).map((l) => ({ ...l, phase: p.name }))).filter((l) => l.url && !seen.has(l.url) && seen.add(l.url))
      .map((l) => ({ group: 'links', sortKey: '2', el: h('tr', {},
        h('td', { class: 'strong' }, h('span', { class: 'name-cell' }, icon('link', 18), ext(l.url, l.label || host(l.url) || l.url, 'cell-main'), h('span', { class: 'faint hide-m' }, host(l.url))),
          h('span', { class: 'cell-sub' }, `${l.phase} \u00b7 ${host(l.url)}`)),
        h('td', { class: 'hide-m' }, `Phase \u00b7 ${l.phase}`),
        h('td', { class: 'num hide-m' }, '\u2014'),
        h('td', { class: 'hide-m' }, ''),
        h('td', { class: 'acts' }, h('span', { class: 'sp-acts' }, ext(l.url, 'Open')))) }));
    links.push(...phaseLinks);
    const files = fileRows().map((f) => ({ group: 'files', sortKey: `3${f.type}`, el: h('tr', {},
      h('td', { class: 'strong' }, h('span', { class: 'name-cell' }, icon(f.ic, 18), f.url ? ext(f.url, f.name, 'cell-main') : h('span', { class: 'cell-main' }, f.name)),
        h('span', { class: 'cell-sub' }, `${f.type} · ${f.size}`)),
      h('td', { class: 'hide-m' }, f.type),
      h('td', { class: 'num hide-m' }, f.size),
      h('td', { class: 'hide-m' }, f.at),
      h('td', { class: 'acts' }, h('span', { class: 'sp-acts' }, f.url ? ext(f.url, 'Open') : null,
        editable && f.ic === 'monitor' && api?.upload ? h('button', { type: 'button', class: 'link-btn hide-m', title: 'Make the image that shows when you share this link',
          onclick: () => coverFor([f.path]) }, f.cover ? 'Refresh preview' : 'Add preview') : null,
        editable && f.ic === 'monitor' && api?.notify ? h('button', { type: 'button', class: 'icon-x', title: 'Email it to the team', 'aria-label': `Email ${f.name} to the team`,
          onclick: () => emailTeam({ kind: 'presentation', path: f.path, title: f.name.replace(/^./, (x) => x.toUpperCase()), eyebrow: 'Email the presentation',
            hint: 'They get the deck with its share image, a link to the portal and the open action items.' }) }, icon('mail', 16)) : null,
        editable ? h('button', { type: 'button', class: 'icon-x', 'aria-label': `Remove ${f.name}`, onclick: () => removeFiles(f.path) }, icon('x', 16)) : null))) }));
    const all = [...docs, ...links, ...files];
    const n = { all: all.length, documents: docs.length, links: links.length, files: files.length };
    const shown = all.filter((r) => fileFilter === 'all' || r.group === fileFilter).sort((a, b) => sortDir * a.sortKey.localeCompare(b.sortKey));
    const bar = h('div', { class: 'tabbar', role: 'tablist' }, [['all', 'All'], ['documents', 'Documents'], ['links', 'Links'], ['files', 'Files']].map(([k, label]) =>
      h('button', { type: 'button', role: 'tab', class: fileFilter === k ? 'on' : '', 'aria-selected': String(fileFilter === k), onclick: () => { fileFilter = k; fileList(); } },
        h('span', {}, label), h('span', { class: 'ct' }, String(n[k])))),
      h('span', { class: 'tabbar-note hide-m' }, sortDir > 0 ? 'Sorted by type' : 'Sorted by type, reversed'));
    const rows = shown.map((r) => r.el);
    if (!rows.length && !addingLink) rows.push(h('tr', { class: 'empty' }, h('td', { colspan: '5' }, editable
      ? 'Proposals and agreements show up here on their own. Upload a presentation folder or files, or add a link. Only this client\u2019s team can open them.'
      : 'Documents, links and files will show up here.')));
    if (editable && (fileFilter === 'all' || fileFilter === 'links')) rows.push(addingLink === 'new' ? linkEditRow() : addCta('Add link', 5, () => { addingLink = 'new'; fileList(); }));
    const typeHead = h('button', { type: 'button', class: 'sort', onclick: () => { sortDir *= -1; fileList(); } }, 'Type', icon('chevronDown', 14));
    if (sortDir < 0) typeHead.classList.add('up');
    fill(filesPane, bar, ...(dropOpen && dropZone ? [dropZone] : []), table([{ label: 'Name' }, { label: typeHead, cls: 'hide-m w-type' }, { label: 'Size', cls: 'num hide-m w-size' }, { label: 'Updated', cls: 'hide-m w-upd' }, { cls: 'acts w-acts' }], rows, { cls: 'files' }));
    if (addingLink) filesPane.querySelector('.ir-input')?.focus();
    drawTabs();
  }
  function linkEditRow(l) {
    const url = input({ type: 'url', placeholder: 'https://…', value: l?.url || '', 'aria-label': 'Link address' });
    const label = input({ placeholder: 'Label (Figma file, brand guide…)', value: l?.label || '', 'aria-label': 'Label' });
    const close = () => { addingLink = null; fileList(); };
    return editRow([h('td', {}, label), h('td', { colspan: '3', class: 'hide-m-not' }, url)], {
      cancel: close,
      save: () => {
        let u = url.value.trim();
        if (!u) { url.focus(); return 'Paste the link address.'; }
        if (!/^(https?:\/\/|\/)/i.test(u)) u = `https://${u}`;
        const next = { label: label.value.trim(), url: u };
        if (l) Object.assign(l, next); else d.links.push({ id: uid(), addedAt: new Date().toISOString(), ...next });
        close(); changed();
      },
    });
  }
  // Upload opens a drop area under the Files tab bar. Drag files or a presentation folder from the desktop onto it,
  // or use its two buttons. Dragging files over the pane opens it too.
  let dropOpen = false, dropZone = null;
  const upStatus = h('span', { class: 'small up-status', role: 'status' });
  if (editable) {
    const pick = (dir) => {
      const inp = h('input', { type: 'file', multiple: true, ...(dir ? { webkitdirectory: '' } : {}) });
      inp.onchange = () => upload([...inp.files]);
      inp.click();
    };
    const hint = h('p', { class: 'dz-title' });
    const idle = () => { hint.textContent = 'Drag files or a presentation folder here'; };
    idle();
    dropZone = h('div', { class: 'dropzone' },
      h('span', { class: 'dz-icon' }, icon('upload', 20)), hint,
      h('p', { class: 'dz-sub' }, 'A presentation is a folder with an index.html. Only this client\u2019s team can open them.'),
      h('div', { class: 'dz-btns' },
        pbtn('Files', { style: 'secondary', size: 'sm', lead: 'file', onclick: () => pick(false) }),
        pbtn('Presentation folder', { style: 'secondary', size: 'sm', lead: 'monitor', onclick: () => pick(true) })),
      h('button', { type: 'button', class: 'icon-x dz-close', 'aria-label': 'Close upload area', onclick: () => { dropOpen = false; fileList(); } }, icon('x', 16)));
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    let depth = 0;
    const leave = () => { depth = 0; dropZone.classList.remove('over'); idle(); };
    dropZone.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; dropZone.classList.add('over');
      const n = e.dataTransfer.items?.length || 0; hint.textContent = n > 1 ? `Drop ${n} items here` : 'Drop it here'; });
    dropZone.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    dropZone.addEventListener('dragleave', () => { if (--depth <= 0) leave(); });
    dropZone.addEventListener('drop', async (e) => { e.preventDefault(); leave(); upload(await droppedFiles(e.dataTransfer)); });
    // Files dragged over the pane open the drop area; a drop that misses it does nothing instead of opening the file.
    filesPane.addEventListener('dragenter', (e) => { if (hasFiles(e) && !dropOpen) { dropOpen = true; fileList(); } });
    filesPane.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    filesPane.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });
    const btn = pbtn('Upload', { style: 'neutral', lead: 'upload', onclick: () => { dropOpen = !dropOpen; fileList(); } });
    toolsFor.files = h('div', { class: 'pop-wrap' }, upStatus, btn);
  }
  // Walks dropped folders so their files keep their paths (deck/index.html, deck/img/a.png).
  async function droppedFiles(dt) {
    const entries = [...(dt.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
    if (!entries.length) return [...(dt.files || [])].map((f) => ({ file: f, path: f.name }));
    const out = [];
    const fileOf = (en) => new Promise((res, rej) => en.file(res, rej));
    const readAll = async (dir) => { const r = dir.createReader(), all = []; for (;;) { const b = await new Promise((res, rej) => r.readEntries(res, rej)); if (!b.length) return all; all.push(...b); } };
    const walk = async (en) => {
      if (en.isFile) out.push({ file: await fileOf(en), path: en.fullPath.replace(/^\//, '') });
      else if (en.isDirectory) for (const c of await readAll(en)) await walk(c);
    };
    for (const en of entries) await walk(en);
    return out;
  }
  async function upload(items) {
    const status = upStatus;
    items = items.map((f) => (f instanceof File ? { file: f, path: f.webkitRelativePath || f.name } : f))
      .filter(({ path }) => !/(^|\/)\.|Thumbs\.db$/.test(path));
    let n = 0;
    for (const { file, path } of items) {
      status.textContent = `Uploading ${++n} of ${items.length}\u2026`;
      try { d.files = (await api.upload(file, path)).files; }
      catch (e) { status.textContent = e.message; return; }
    }
    // A presentation folder gets a share image of its first slide.
    await coverFor([...new Set(items.filter((i) => /^[^/]+\/index\.html$/.test(i.path)).map((i) => i.path.split('/')[0]))]);
    status.textContent = items.length ? 'Uploaded' : '';
    setTimeout(() => { status.textContent = ''; }, 2500);
    if (items.length) dropOpen = false;
    fileList();
  }
  // Renders the deck's first slide in a hidden frame and saves it as <folder>/_cover.png. The file server
  // puts that image and the deck's title in the share preview, so a pasted link shows the slide.
  async function coverFor(folders) {
    for (const folder of folders) {
      const index = d.files.find((f) => f.path === `${folder}/index.html`);
      if (!index) continue;
      upStatus.textContent = 'Making the share image\u2026';
      const fr = h('iframe', { src: index.url, 'aria-hidden': 'true', tabindex: '-1', style: 'position:fixed;left:-12000px;top:0;width:1200px;height:630px;border:0' });
      try {
        const loaded = new Promise((res, rej) => { fr.onload = res; setTimeout(() => rej(new Error('The presentation took too long to load.')), 20000); });
        document.body.append(fr);
        await loaded;
        const win = fr.contentWindow, doc = fr.contentDocument;
        await new Promise((r) => setTimeout(r, 2500)); // let the first slide finish animating in
        await doc.fonts?.ready;
        if (!win.htmlToImage) await new Promise((res, rej) => {
          const sc = doc.createElement('script'); sc.src = '/sign/admin/vendor/html-to-image.js'; sc.onload = res; sc.onerror = () => rej(new Error('Could not load the image tool.')); doc.head.append(sc);
        });
        const blob = await win.htmlToImage.toBlob(doc.body, { width: 1200, height: 630, pixelRatio: 1,
          backgroundColor: win.getComputedStyle(doc.body).backgroundColor, filter: (n) => !['BUTTON', 'NAV'].includes(n.tagName) });
        if (!blob) throw new Error('The share image came out empty.');
        d.files = (await api.upload(new File([blob], '_cover.png', { type: 'image/png' }), `${folder}/_cover.png`)).files;
        upStatus.textContent = 'Share image saved';
      } catch (e) { upStatus.textContent = `No share image: ${e.message}`; }
      finally { fr.remove(); }
    }
    if (folders.length) { setTimeout(() => { upStatus.textContent = ''; }, 3000); fileList(); }
  }
  async function removeFiles(path) {
    if (!confirm(`Remove ${path} from this client's folder?`)) return;
    try { d.files = (await api.deleteFiles(path)).files; fileList(); } catch (e) { alert(e.message); }
  }

  // ---------- meetings and updates ----------
  const eventsBody = h('div', { class: 'ev-body' });
  function eventList() {
    const t = today();
    const upcoming = d.events.filter((e) => !isPast(e)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const past = d.events.filter(isPast).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    const tile = (e) => h('div', { class: 'ev-date' }, h('span', {}, fmtDay(e.date, { month: 'short' })), h('strong', {}, fmtDay(e.date, { day: 'numeric' })));
    const kind = (e) => e.kind === 'meeting' ? 'Meeting' : e.kind === 'milestone' ? 'Milestone' : 'Update';
    const open = (e) => ({ tabindex: '0', role: 'button', onclick: () => eventPanel(e), onkeydown: (k) => k.key === 'Enter' && eventPanel(e) });
    // The card shows the next meeting, or once it has passed, the latest one with a Review button.
    const next = upcoming[0] || past[0];
    const done = next && isPast(next);
    const inDays = next ? dayCount(t, next.date) - 1 : 0;
    const nextCard = next ? h('div', { class: 'ev-next' },
      h('div', { class: 'ev-next-top clickable', ...open(next) }, tile(next),
        h('div', { class: 'sp-main' },
          h('span', { class: 'ev-tag' }, done ? `Last meeting \u00b7 ${inDays === 0 ? 'today' : inDays === -1 ? 'yesterday' : fmtDay(next.date)}` : `Next \u00b7 ${inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : `in ${inDays} days`}`),
          h('strong', {}, next.title || 'Untitled'),
          h('span', { class: 'small' }, [fmtDay(next.date, { weekday: 'short' }), next.time && to12(next.time), next.link && /meet\.google/.test(next.link) ? 'Google Meet' : next.link ? 'Video call' : kind(next)].filter(Boolean).join(' \u00b7 ')))),
      done ? pbtn('Review meeting', { style: editable || next.notes ? 'primary' : 'neutral', size: '', cls: 'ev-join', onclick: () => eventPanel(next) })
        : next.link ? pbtn('Join meeting', { style: 'primary', size: '', href: next.link, cls: 'ev-join' }) : null) : null;
    if (nextCard && !done) nextCard.querySelector('.ev-join')?.setAttribute('target', '_blank');
    const rest = [...upcoming, ...past].filter((e) => e !== next);
    fill(eventsBody, 
      d.events.length ? null : h('p', { class: 'muted' }, editable ? 'Add meetings, updates and milestones. Notes are shared with the client.' : 'Meetings and updates will show up here.'),
      nextCard,
      rest.length ? h('ul', { class: 'sp-list ev-list' }, rest.map((e) => h('li', { class: 'ev clickable', ...open(e) }, tile(e),
        h('div', { class: 'sp-main' }, h('strong', {}, e.title || 'Untitled'), h('span', { class: 'small' }, [kind(e), e.time && to12(e.time), e.notes ? (isPast(e) ? 'Summary' : 'Notes added') : ''].filter(Boolean).join(' \u00b7 '))),
        e.notes ? h('span', { class: 'ev-notes', title: 'Has notes' }, icon('file', 16)) : null))) : null);
    drawTabs(); g.update();
  }
  const addEvent = () => eventPanel({ id: uid(), date: today(), time: '', kind: 'meeting', title: '', link: '', notes: '' }, true);
  const eventsSection = h('section', { class: 'sp-section' },
    h('div', { class: 'sp-section-head' }, h('h2', {}, 'Meetings and updates'), editable ? pbtn('Add', { style: 'neutral', size: 'sm', lead: 'plus', onclick: addEvent }) : null),
    eventsBody);

  // ---------- team ----------
  const teamBody = h('div');
  const when = (s) => s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
  function teamList() {
    fill(teamBody, d.members.length ? h('ul', { class: 'sp-list team' }, d.members.map((m) => h('li', {},
      h('span', { class: 'av', 'aria-hidden': 'true' }, initials(m)),
      h('div', { class: 'sp-main' }, h('strong', {}, m.name || m.email), h('span', { class: 'small' },
        [m.name ? m.email : '', m.lastSignIn ? `Signed in ${when(m.lastSignIn)}` : m.invitedAt ? `Invited ${when(m.invitedAt)}` : editable ? 'Not invited yet' : ''].filter(Boolean).join(' \u00b7 '))),
      editable ? h('span', { class: 'sp-acts' },
        m.lastSignIn ? null : h('button', { type: 'button', class: 'link-btn', onclick: () => inviteModal([m.email]) }, 'Resend'),
        h('button', { type: 'button', class: 'icon-x', 'aria-label': `Remove ${m.email}`, onclick: () => { if (confirm(`Remove ${m.email} from the portal?`)) { d.members = d.members.filter((x) => x !== m); changed(); teamList(); avatars(); } } }, icon('x', 16))) : null)))
      : h('p', { class: 'muted' }, editable ? 'Invite the people on this client\u2019s side. Each one signs in with their own email.' : 'No one yet.'));
    drawTabs();
  }
  const teamSection = (editable || d.members.length) ? h('section', { class: 'sp-section' },
    h('div', { class: 'sp-section-head' }, h('h2', {}, 'Team'), editable ? pbtn('Invite', { style: 'neutral', size: 'sm', lead: 'userPlus', onclick: () => inviteModal() }) : null),
    teamBody) : null;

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
        teamList(); avatars();
        d.members = (await api.invite([...chips.emails], note.value.trim())).members;
        teamList(); avatars();
      } },
    });
    btn = dlg.primary;
    btn.querySelector('span').textContent = chips.emails.length > 1 ? `Invite ${chips.emails.length} people` : 'Send invite';
    btn.disabled = !chips.emails.length;
    chips.input.focus();
  }

  // Branded email to the team about a meeting or a presentation (Andrew sends these by hand).
  function emailTeam({ kind, eventId, path, title, eyebrow, hint }) {
    let btn;
    const label = (n) => n > 1 ? `Email ${n} people` : 'Send email';
    const chips = emailChips({
      initial: d.members.map((m) => m.email),
      labelFor: (e) => d.members.find((m) => m.email === e)?.name || null,
      onChange: (emails) => { if (btn) { btn.querySelector('span').textContent = label(emails.length); btn.disabled = !emails.length; } },
    });
    const note = h('textarea', { class: 'sd-note', rows: 2, placeholder: 'Add a note to the email (optional)', 'aria-label': 'Note' });
    chips.input.id = 'spEmailTo';
    const dlg = sdDialog({
      eyebrow, title, err: chips.err,
      body: h('div', {}, h('label', { class: 'sd-label', for: 'spEmailTo' }, 'To'), chips.el, h('p', { class: 'sd-hint' }, hint), note),
      primary: { label: 'Send email', icon: 'send', busy: 'Sending…', run: async () => {
        if (!chips.flush()) return false;
        if (!chips.emails.length) { chips.err.textContent = 'Add at least one email address.'; chips.input.focus(); return false; }
        await api.notify({ kind, eventId, path, emails: [...chips.emails], message: note.value.trim() });
      } },
    });
    btn = dlg.primary;
    btn.querySelector('span').textContent = label(chips.emails.length);
    btn.disabled = !chips.emails.length;
  }

  // ---------- header: meta line, actions, avatars, More sheet ----------
  const avatarsEl = h('button', { type: 'button', class: 'av-stack', title: 'Team', onclick: () => { if (MOBILE.matches) show('team'); else teamSection?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
  function avatars() {
    const m = d.members, shown = m.slice(0, 3);
    avatarsEl.hidden = !m.length;
    avatarsEl.setAttribute('aria-label', `Team: ${plural(m.length, 'person').replace('persons', 'people')}`);
    fill(avatarsEl, ...shown.map((x) => h('span', { class: 'av' }, initials(x))), m.length > 3 ? h('span', { class: 'av more' }, `+${m.length - 3}`) : null);
  }
  avatars();
  const canImport = editable && !!api?.importItem;
  const importIt = () => importDialog();
  const meta = h('p', { class: 'sp-meta-line' });
  function drawMeta() {
    const t = today();
    const first = [...d.phases].sort((a, b) => a.start.localeCompare(b.start))[0];
    const next = d.events.filter((e) => e.date >= t).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
    meta.textContent = [d.project, d.members.length ? plural(d.members.length, 'person').replace('persons', 'people') : '',
      first ? `${first.start > t ? 'Starts' : 'Started'} ${fmtDay(first.start)}` : '', next ? `Next: ${next.title}, ${fmtDay(next.date)}` : ''].filter(Boolean).join('  \u00b7  ');
  }
  drawMeta();
  const actions = h('div', { class: 'sp-actions' },
    status,
    canImport ? pbtn('Import', { style: 'ghost', lead: 'download', onclick: importIt, title: 'Import a proposal or document' }) : null,
    editable ? pbtn('Add phase', { style: 'neutral', lead: 'calendarPlus', onclick: startAddPhase }) : null,
    editable ? h('span', { class: 'sp-vsep', 'aria-hidden': 'true' }) : null,
    avatarsEl,
    editable ? pbtn('Invite', { style: 'primary', size: '', lead: 'userPlus', onclick: () => inviteModal() }) : null);
  const themeLabel = () => document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode';
  function moreSheet() {
    const items = [
      ...(editable ? [{ icon: 'userPlus', label: 'Invite people', onclick: () => inviteModal() },
        { icon: 'calendarPlus', label: 'Add phase', onclick: startAddPhase },
        canImport ? { icon: 'download', label: 'Import a proposal or document', onclick: importIt } : null] : []),
      ...menu,
      { icon: 'moon', label: themeLabel(), onclick: () => document.querySelector('.theme-toggle')?.click() },
    ].filter(Boolean);
    const dlg = h('dialog', { class: 'bsheet', 'aria-label': 'More' },
      h('div', { class: 'bs-grab', 'aria-hidden': 'true' }),
      h('div', { class: 'bs-head' }, h('strong', {}, d.name || 'Client'), d.project ? h('span', { class: 'small' }, d.project) : null),
      h('div', { class: 'bs-list' }, items.map((it) => {
        const kids = [icon(it.icon, 20), h('span', {}, it.label)];
        return it.href ? h('a', { class: it.danger ? 'danger' : undefined, href: it.href, target: it.external ? '_blank' : undefined, rel: 'noopener', onclick: () => dlg.close() }, kids)
          : h('button', { type: 'button', class: it.danger ? 'danger' : undefined, onclick: (e) => { dlg.close(); it.onclick(e); } }, kids);
      })));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }
  const moreBtn = pbtn('', { style: 'neutral', lead: 'dots', title: 'More', onclick: moreSheet, cls: 'm-only sp-more' });
  const header = h('header', { class: 'sp-header' },
    h('div', { class: 'sp-title' }, title, meta),
    actions,
    h('div', { class: 'sp-mbar m-only' }, moreBtn)); // the avatars move in here on phones

  // ---------- panels ----------
  function sheet(titleText, body, foot) {
    const dlg = h('dialog', { class: 'sp-sheet' },
      h('div', { class: 'sp-sheet-head' }, h('h2', {}, titleText), h('button', { type: 'button', class: 'icon-x lg', 'aria-label': 'Close', onclick: () => dlg.close() }, icon('x', 20))),
      h('div', { class: 'sp-sheet-body' }, body), foot ? h('div', { class: 'sp-sheet-foot' }, foot) : null);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    return dlg;
  }

  function phasePanel(p, edit = false) {
    if (!editable || (!edit && p.name !== 'New phase')) {
      const foot = editable ? [h('span', { class: 'spacer' }), pbtn('Edit', { style: 'primary', lead: 'edit', onclick: () => { view.close(); phasePanel(p, true); } })] : null;
      const view = sheet(p.name, h('div', { class: 'sp-stack' },
        h('div', { class: 'sp-meta' }, pill(STATUS[p.status] || 'Planned', tone[p.status]), h('span', {}, `${longDate(p.start)} – ${longDate(p.end)}`)),
        p.summary ? richView(p.summary) : h('p', { class: 'muted' }, 'Details about this phase will show up here.'),
        p.links?.length ? h('div', {}, h('h3', {}, 'Deliverables and links'), h('ul', { class: 'sp-list' }, p.links.map((l) => h('li', {}, ext(l.url, l.label || l.url))))) : null), foot);
      return view;
    }
    const name = h('input', { type: 'text', value: p.name, 'aria-label': 'Phase name', class: 'sp-title-input' });
    const start = datePicker(p.start, { placeholder: 'Start' }), end = datePicker(p.end, { placeholder: 'End' });
    const status = h('select', {}, Object.entries(STATUS).map(([k, v]) => h('option', { value: k, selected: (p.status || 'planned') === k }, v)));
    const editor = richText({ html: p.summary, placeholder: 'What happens in this phase, what was done, and where to find it. Paste a summary or links here.', onInput: (v) => { p.summary = v; } });
    const linksUl = h('ul', { class: 'sp-list' });
    const drawLinks = () => fill(linksUl, ...(p.links || []).map((l) => h('li', {}, h('div', { class: 'sp-main' }, ext(l.url, l.label || l.url)),
      h('button', { type: 'button', class: 'icon-x', 'aria-label': 'Remove', onclick: () => { p.links = p.links.filter((x) => x !== l); drawLinks(); } }, icon('x', 16)))));
    drawLinks();
    const ll = h('input', { type: 'text', placeholder: 'Label (Figma file, final deck…)' }), lu = h('input', { type: 'url', placeholder: 'https://…' });
    const addLink = h('form', { class: 'sp-add', onsubmit: (e) => {
      e.preventDefault();
      let u = lu.value.trim(); if (!u) return;
      if (!/^(https?:\/\/|\/)/i.test(u)) u = `https://${u}`;
      (p.links ||= []).push({ id: uid(), label: ll.value.trim(), url: u }); ll.value = lu.value = ''; drawLinks();
    } }, ll, lu, pbtn('Add', { style: 'neutral', type: 'submit' }));
    let removed = false;
    const dlg = sheet('Phase', h('div', { class: 'sp-stack' },
      name,
      h('div', { class: 'sp-row3' }, h('div', { class: 'f' }, 'Starts', start.el), h('div', { class: 'f' }, 'Ends', end.el), h('label', { class: 'f' }, 'Status', status)),
      h('div', {}, h('h3', {}, 'Summary'), editor),
      h('div', {}, h('h3', {}, 'Deliverables and links'), linksUl, addLink)),
      [h('button', { type: 'button', class: 'link-btn danger', onclick: () => { if (confirm(`Delete "${p.name}"?`)) { removed = true; d.phases.splice(d.phases.indexOf(p), 1); dlg.close(); } } }, 'Delete phase'),
       h('span', { class: 'spacer' }), pbtn('Done', { style: 'primary', onclick: () => dlg.close() })]);
    dlg.addEventListener('close', () => {
      if (!removed) {
        p.name = name.value.trim() || 'Untitled phase';
        if (start.value) p.start = start.value;
        p.end = end.value && end.value >= p.start ? end.value : p.start;
        p.status = status.value;
      }
      g.update(d.phases); phaseList(); drawMeta(); changed();
    });
    setTimeout(() => { if (p.name === 'New phase') name.select(); }, 30);
  }

  // Meeting notes, two tabs: paste notes from any note-taker (Willow, Granola, Otter…) on the left; the summary and
  // the action items it found on the right. Pasting reads the notes right away, and the panel's one Save button
  // keeps the summary and adds the ticked action items.
  function notesTool(e, titleIn, onPending) {
    const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + ta.offsetHeight - ta.clientHeight}px`; };
    let tab = e.notes || !isPast(e) ? 'summary' : 'paste', rows = [], busy = false, lastRead = '';
    const seg = h('div', { class: 'seg nt-tabs', role: 'tablist' });
    const drawTabsBar = () => fill(seg, [['paste', 'Paste notes'], ['summary', 'Summary']].map(([k, v]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), class: tab === k ? 'on' : '', onclick: () => show(k) }, v,
        k === 'summary' && rows.length ? h('span', { class: 'ct' }, String(rows.filter((r) => r.get()).length)) : null)));

    // Paste tab
    const raw = h('textarea', { class: 'nt-raw', rows: '8', placeholder: 'Paste notes or a transcript from Willow or any note-taker. The summary and action items are written for you.' });
    raw.value = e.transcript || '';
    const status = h('p', { class: 'nt-status', role: 'status' });
    let timer;
    raw.addEventListener('input', () => { e.transcript = raw.value; grow(raw); clearTimeout(timer); timer = setTimeout(read, 1500); });
    raw.addEventListener('paste', () => { clearTimeout(timer); setTimeout(read, 50); });
    const pastePane = h('div', { class: 'nt-pane' }, raw, status);

    // Summary tab
    const editor = richText({ html: e.notes, placeholder: 'What we discussed, decisions, what\u2019s next…', onInput: (v) => { e.notes = v; } });
    const list = h('div', { class: 'nt-out' });
    const summaryPane = h('div', { class: 'nt-pane' }, editor, list);

    async function read() {
      const text = raw.value.trim();
      if (busy || text.length < 20 || text === lastRead) return;
      busy = true; lastRead = text;
      status.textContent = 'Reading the notes\u2026'; status.className = 'nt-status busy';
      try {
        const r = await api.digest({ text, date: e.date, title: titleIn.value.trim() });
        if (r.summary) { editor.querySelector('.rt-area').innerHTML = r.summary; e.notes = r.summary; }
        setRows(r.actions || []);
        status.textContent = r.engine === 'basic' ? 'Done. Found with the basic reader; add an Anthropic key for smarter summaries.' : 'Done.';
        status.className = 'nt-status';
        show('summary');
      } catch (x) { status.textContent = x.message; status.className = 'nt-status err'; lastRead = ''; }
      busy = false;
    }
    function setRows(found) {
      rows = found.map((a) => {
        const on = h('input', { type: 'checkbox', checked: true, class: 'nt-tick', 'aria-label': 'Add this action item' });
        const text = h('textarea', { class: 'nt-text', rows: '1', 'aria-label': 'Action item' });
        text.value = a.text;
        text.addEventListener('input', () => grow(text));
        let owner = a.owner === 'andrew' ? 'andrew' : 'client';
        const who = h('div', { class: 'seg nt-owner', role: 'radiogroup', 'aria-label': 'Owner' });
        const drawWho = () => fill(who, [['client', 'Client'], ['andrew', 'You']].map(([k, v]) =>
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(owner === k), class: owner === k ? 'on' : '', onclick: () => { owner = k; drawWho(); } }, v)));
        drawWho();
        const due = datePicker(a.due || '', { placeholder: 'Due date' });
        const el = h('li', { class: 'nt-row' }, h('div', { class: 'nt-main' }, text, h('div', { class: 'nt-meta' }, who, due.el)), on);
        return { el, text, get: () => on.checked && text.value.trim() ? { text: text.value.trim().replace(/\s*\n\s*/g, ' '), owner, due: due.value } : null };
      });
      drawList();
    }
    function drawList() {
      const saved = d.actions.filter((a) => a.eventId === e.id);
      fill(list,
        h('h3', { class: 'nt-h' }, 'Action items'),
        rows.length || saved.length ? h('ul', { class: 'nt-list' },
          saved.map((a) => h('li', { class: 'nt-row saved' }, h('div', { class: 'nt-main' }, h('span', { class: 'nt-saved-text' }, a.text),
            h('span', { class: 'small muted' }, [a.owner === 'andrew' ? 'You' : 'Client', a.due ? `Due ${fmtDay(a.due)}` : '', 'Added'].filter(Boolean).join(' \u00b7 '))), icon('check', 18))),
          rows.map((r) => r.el))
          : h('p', { class: 'muted small' }, 'Paste the meeting notes and the action items show up here.'));
      requestAnimationFrame(() => rows.forEach((r) => grow(r.text)));
      onPending();
    }
    list.addEventListener('change', () => { drawTabsBar(); onPending(); });
    list.addEventListener('input', onPending);
    function show(k) {
      tab = k; drawTabsBar();
      pastePane.hidden = k !== 'paste'; summaryPane.hidden = k !== 'summary';
      if (k === 'paste') requestAnimationFrame(() => grow(raw)); else rows.forEach((r) => grow(r.text));
    }
    drawList(); show(tab);
    return {
      el: h('section', { class: 'nt' }, seg, pastePane, summaryPane),
      pending: () => rows.filter((r) => r.get()).length,
      /** Adds the ticked action items to the client's list, linked to this meeting. */
      commit() {
        const picked = rows.map((r) => r.get()).filter(Boolean);
        for (const a of picked) d.actions.push({ id: uid(), done: false, doneAt: '', eventId: e.id, ...a });
        rows = [];
        return picked.length;
      },
    };
  }

  // A meeting opens as a read-only view (for clients, and for Andrew too); Edit switches to the form.
  function eventPanel(e, isNew, edit = false) {
    if (!editable || (!isNew && !edit)) {
      const past = isPast(e), acts = d.actions.filter((a) => a.eventId === e.id);
      const t = today(), inDays = dayCount(t, e.date) - 1;
      const when = past ? (inDays === 0 ? 'Earlier today' : inDays === -1 ? 'Yesterday' : 'Past meeting')
        : inDays === 0 ? 'Today' : inDays === 1 ? 'Tomorrow' : `In ${inDays} days`;
      const kindLabel = e.kind === 'meeting' ? 'Meeting' : e.kind === 'milestone' ? 'Milestone' : 'Update';
      // Top: the same date card as the main page, with a real Join button while the meeting is ahead.
      const head = h('div', { class: 'ev-next ev-view-head' },
        h('div', { class: 'ev-next-top' },
          h('div', { class: 'ev-date' }, h('span', {}, fmtDay(e.date, { month: 'short' })), h('strong', {}, fmtDay(e.date, { day: 'numeric' }))),
          h('div', { class: 'sp-main' },
            h('span', { class: 'ev-tag' }, when),
            h('strong', {}, longDate(e.date)),
            h('span', { class: 'small' }, [e.time && to12(e.time), e.link && /meet\.google/.test(e.link) ? 'Google Meet' : e.link ? 'Video call' : kindLabel].filter(Boolean).join(' \u00b7 ')))),
        e.link && !past ? pbtn('Join meeting', { style: 'primary', size: '', href: e.link, cls: 'ev-join' }) : null);
      head.querySelector('.ev-join')?.setAttribute('target', '_blank');
      // Action items from this meeting, with a box to tick off (clients tick their own).
      const actsList = h('ul', { class: 'ev-acts' });
      const drawActs = () => fill(actsList, acts.map((a) => {
        const canTick = editable || a.owner === 'client';
        const box = h('input', { type: 'checkbox', checked: a.done, disabled: !canTick, 'aria-label': `Done: ${a.text}` });
        box.onchange = async () => {
          a.done = box.checked; a.doneAt = a.done ? new Date().toISOString() : '';
          if (editable) changed();
          else try { await onToggleAction(a); } catch (err) { a.done = !a.done; alert(err.message); }
          drawActs(); actionList();
        };
        return h('li', { class: a.done ? 'done' : '' }, h('label', { class: 'ev-act' }, box,
          h('span', { class: 'sp-main' }, h('span', { class: 'ev-act-text' }, a.text),
            h('span', { class: 'small' }, [a.owner === 'andrew' ? (editable ? 'You' : 'Andrew') : (editable ? 'Client' : 'Your team'), a.due ? `Due ${fmtDay(a.due)}` : ''].filter(Boolean).join(' \u00b7 ')))));
      }));
      drawActs();
      const foot = editable ? [h('span', { class: 'spacer' }),
        pbtn(past && !e.notes ? 'Add summary' : 'Edit', { style: 'primary', lead: past && !e.notes ? 'plus' : 'edit', onclick: () => { view.close(); eventPanel(e, false, true); } })] : null;
      const view = sheet(e.title, h('div', { class: 'sp-stack' },
        head,
        h('div', {}, h('h3', {}, past ? 'Summary' : 'Notes'),
          e.notes ? richView(e.notes) : h('p', { class: 'muted' }, past ? 'The summary will show up here soon.' : 'Notes will be added after the meeting.')),
        acts.length ? h('div', {}, h('h3', {}, 'Action items'), actsList) : null), foot);
      return view;
    }
    const titleIn = h('input', { type: 'text', value: e.title, placeholder: 'Kickoff call, design review…', class: 'sp-title-input', 'aria-label': 'Title' });
    const date = datePicker(e.date, { placeholder: 'Date' }), time = timePicker(e.time, { placeholder: 'Time' });
    const kind = h('select', {}, [['meeting', 'Meeting'], ['update', 'Update'], ['milestone', 'Milestone']].map(([k, v]) => h('option', { value: k, selected: e.kind === k }, v)));
    const link = h('input', { type: 'url', value: e.link, placeholder: 'Google Meet or other video link' });
    let saveBtn = null;
    const tool = api?.digest ? notesTool(e, titleIn, () => drawSave()) : null;
    const notes = tool ? null : richText({ html: e.notes, placeholder: 'What we discussed, decisions, what\u2019s next…', onInput: (v) => { e.notes = v; } });
    let removed = false, emailAfterClose = false;
    // One button: "Save meeting summary" once there is something to save from the notes, otherwise Add or Done.
    saveBtn = pbtn(isNew ? 'Add' : 'Done', { style: 'primary', onclick: () => dlg.close() });
    function drawSave() {
      if (!saveBtn) return;
      const n = tool?.pending() || 0;
      saveBtn.querySelector('span').textContent = n || (e.transcript || (isPast(e) && e.notes)) && !isNew ? 'Save meeting summary' : isNew ? 'Add' : 'Done';
    }
    const dlg = sheet(isNew ? 'New meeting or update' : 'Meeting or update', h('div', { class: 'sp-stack' },
      titleIn,
      h('div', { class: 'sp-row3' }, h('div', { class: 'f' }, 'Date', date.el), h('div', { class: 'f' }, 'Time', time.el), h('label', { class: 'f' }, 'Type', kind)),
      h('label', { class: 'f' }, 'Video link', link),
      tool ? tool.el : h('div', {}, h('h3', {}, isPast(e) ? 'Summary' : 'Notes'), notes)),
      [isNew ? null : h('button', { type: 'button', class: 'link-btn danger', onclick: () => { removed = true; d.events = d.events.filter((x) => x !== e); dlg.close(); } }, 'Delete'),
       h('span', { class: 'spacer' }),
       api?.notify ? pbtn('Email the team', { style: 'neutral', lead: 'mail', cls: 'sheet-email', title: 'Email the team', onclick: () => {
         if (!titleIn.value.trim()) { titleIn.focus(); return; }
         if (!time.value) { alert('Add a time first so the calendar invite is right.'); return; }
         emailAfterClose = true; dlg.close();
       } }) : null,
       saveBtn]);
    drawSave();
    dlg.addEventListener('close', () => {
      if (!removed) {
        Object.assign(e, { title: titleIn.value.trim(), date: date.value || e.date, time: time.value, kind: kind.value, link: link.value.trim() });
        if (e.link && !/^https?:\/\//i.test(e.link)) e.link = `https://${e.link}`;
        if (isNew && e.title) d.events.push(e);
        if (tool) tool.commit();
      }
      actionList();
      eventList(); drawMeta(); changed();
      if (emailAfterClose && !removed && e.title) emailTeam({ kind: 'meeting', eventId: e.id, title: e.title, eyebrow: 'Email the meeting',
        hint: 'They get the time, a Join button and links to add it to Google, Outlook or Apple Calendar.' });
    });
  }

  // Import: pick any proposal or signing document. It links to this client, its contact joins the team,
  // an unnamed client takes the company's name, and a proposal's timeline becomes the phases.
  async function importDialog() {
    const list = h('div', { class: 'imp-list', role: 'radiogroup', 'aria-label': 'Proposals and documents' }, h('p', { class: 'muted' }, 'Loading…'));
    const search = h('input', { type: 'search', class: 'sd-field imp-search', placeholder: 'Search by title, client or email', 'aria-label': 'Search' });
    let items = [], picked = null;
    const dlg = sdDialog({
      eyebrow: 'Import', title: 'Bring in a proposal or document',
      body: h('div', {}, search, list,
        h('p', { class: 'sd-hint' }, 'It links to this client and its contact joins the team. A proposal\u2019s timeline becomes the phases.')),
      primary: { label: 'Import', icon: 'download', busy: 'Importing\u2026', run: async () => {
        const it = items.find((x) => x.id === picked);
        if (!it) { dlg.err.textContent = 'Pick a proposal or document.'; return false; }
        if (it.phases && d.phases.length && !confirm(`Replace the current timeline with the ${plural(it.phases, 'phase')} from "${it.title}"?`)) return false;
        const out = await api.importItem(it.kind, it.id);
        Object.assign(d, { members: out.client.members, documents: out.client.documents, proposalIds: out.client.proposalIds, docIds: out.client.docIds });
        if (out.phases.length) { d.phases.splice(0, d.phases.length, ...out.phases); g.update(d.phases); }
        phaseList(); fileList(); teamList(); avatars(); drawMeta(); drawTabs(); changed();
      } },
    });
    const status = (x) => ({ accepted: 'Accepted', completed: 'Signed', sent: 'Sent', viewed: 'Viewed', draft: 'Draft', declined: 'Declined' }[x.status] || x.status || '');
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      const shown = items.filter((x) => !q || [x.title, x.who.name, x.who.email, x.who.company].join(' ').toLowerCase().includes(q));
      fill(list, shown.length ? shown.map((x) => {
        const here = x.client && x.client.id === d.id;
        const radio = h('input', { type: 'radio', name: 'imp', value: x.id, checked: x.id === picked, onchange: () => { picked = x.id; dlg.err.textContent = ''; } });
        return h('label', { class: `imp-row${x.id === picked ? ' on' : ''}` }, radio,
          h('span', { class: 'imp-icon' }, icon(x.kind === 'proposal' ? 'file' : 'edit', 18)),
          h('span', { class: 'imp-main' }, h('strong', {}, x.title || 'Untitled'),
            h('span', { class: 'small' }, [x.kind === 'proposal' ? 'Proposal' : 'Document', status(x), x.who.company || x.who.name || x.who.email,
              x.phases ? plural(x.phases, 'phase') : ''].filter(Boolean).join(' \u00b7 '))),
          h('span', { class: 'imp-tag small' }, here ? 'Linked here' : x.client ? x.client.name : ''));
      }) : h('p', { class: 'muted' }, items.length ? 'Nothing matches that search.' : 'No proposals or documents yet.'));
    };
    list.addEventListener('change', () => { for (const r of list.querySelectorAll('.imp-row')) r.classList.toggle('on', r.querySelector('input').checked); });
    search.addEventListener('input', draw);
    try { items = await api.importable(); draw(); } catch (e) { fill(list, h('p', { class: 'msg err' }, e.message)); }
    search.focus();
  }

  // ---------- layout ----------
  Object.assign(panes, { phases: phasesPane, actions: actionsPane, files: filesPane,
    events: h('div', { class: 'sp-pane sp-pane-pad', hidden: true }), team: h('div', { class: 'sp-pane sp-pane-pad', hidden: true }) });
  const work = h('section', { class: 'sp-work' },
    h('div', { class: 'sp-work-head' }, h('div', { class: 'seg-scroll' }, seg), tools),
    ...Object.values(panes));
  const side = h('aside', { class: 'sp-side' });
  const mbar = header.querySelector('.sp-mbar');
  function layout() {
    if (MOBILE.matches) {
      add(panes.events, eventsSection);
      if (teamSection) add(panes.team, teamSection);
      mbar.prepend(avatarsEl);
      if (status) mbar.prepend(status);
    } else {
      add(side, eventsSection);
      if (teamSection) add(side, teamSection);
      actions.insertBefore(avatarsEl, actions.lastChild?.classList?.contains('pb-primary') ? actions.lastChild : null);
      if (status) actions.prepend(status);
    }
    show(current);
  }
  MOBILE.addEventListener('change', layout);

  phaseList(); actionList(); fileList(); eventList(); teamList();
  layout();

  const el = h('div', { class: 'space' }, header, timeline, h('div', { class: 'sp-grid' }, work, side));
  return { el };
}

/** A meeting counts as passed an hour after it starts (or the day after, when it has no time). */
const isPast = (e) => {
  const t = today();
  if (e.date !== t) return e.date < t;
  if (!e.time) return false;
  const [hh, mm] = e.time.split(':').map(Number), n = new Date();
  return n.getHours() * 60 + n.getMinutes() >= hh * 60 + mm + 60;
};
const to12 = (t) => { const [hh, mm] = t.split(':').map(Number); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`; };
