// Dashboard screens for clients: the list (a tab on the home screen) and each client's project space.
import { h } from '/sign/esign.js';
import { loader } from '/sign/loader.js';
import { setFocus } from '/sign/admin/focus.js';
import { projectSpace } from '/portal/space.js';
import { icon } from '/sign/admin/icons.js';

let ctx; // { app, pw: () => string }
export const initClients = (c) => (ctx = c);

const capi = async (path, opts = {}) => {
  const res = await fetch(`/api/portal/admin/${path}`, {
    ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}), Authorization: `Bearer ${ctx.pw()}` },
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `Request failed (${res.status})`);
  return out;
};
export const listClients = () => capi('clients');

/** The Clients row at the top of the home screen: a title, a line, and cards that scroll sideways. */
export function clientsView(list) {
  const add = h('a', { class: 'pb pb-neutral pb-sm', href: '#client/new' }, icon('plus', 16), h('span', {}, 'New client'));
  const when = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const head = h('div', { class: 'dc-head' },
    h('div', { class: 'dc-title' }, h('h2', {}, 'Clients'), h('p', {}, 'Each client gets a private portal at /portal/ for their team.')), add);
  const row = list.length
    ? h('div', { class: 'dc-row', role: 'list' }, list.map((c) => h('a', { class: 'client-card', role: 'listitem', href: `#client/${c.id}` },
      h('strong', {}, c.name),
      h('span', { class: 'small' }, c.members.length ? c.members.map((m) => m.name || m.email).join(', ') : 'No team members yet'),
      h('span', { class: 'small' }, [
        `${c.proposals} proposal${c.proposals === 1 ? '' : 's'}`, c.phases ? `${c.phases} phase${c.phases === 1 ? '' : 's'}` : '', c.files ? `${c.files} file${c.files === 1 ? '' : 's'}` : '',
      ].filter(Boolean).join(' · ')),
      c.next ? h('span', { class: 'small dc-next' }, `Next: ${c.next.title}, ${when(c.next.date)}`) : null)))
    : h('p', { class: 'muted dc-empty' }, 'No clients yet. They\u2019re created from proposals automatically, or you can add one.');
  return h('section', { class: 'dash-clients' }, head, row);
}

/** One client's space, editable. Saves on its own a moment after each change. */
export async function clientPage(id) {
  ctx.app.replaceChildren(loader('Loading client…'));
  let data;
  try {
    data = id === 'new' ? { name: '', members: [], phases: [], events: [], actions: [], links: [], files: [], documents: [] } : await capi(`client?id=${id}`, { headers: {} });
  } catch (e) { ctx.app.replaceChildren(h('div', { class: 'msg err' }, e.message)); return; }
  // Lets this browser open the client's files at /portal/f/ for the next 12 hours.
  capi('file-cookie', { method: 'POST' }).catch(() => {});

  const state = h('span', { class: 'small save-state' }, '');
  let timer, saving = Promise.resolve();
  const save = () => {
    clearTimeout(timer);
    state.textContent = 'Unsaved changes';
    timer = setTimeout(() => {
      saving = saving.then(async () => {
        if (!data.name.trim()) { state.textContent = 'Add a name to save'; return; }
        state.textContent = 'Saving…';
        try {
          const out = await capi('client', { method: 'POST', body: JSON.stringify(data) });
          if (!data.id) { data.id = out.id; history.replaceState(null, '', `#client/${out.id}`); }
          data.members = out.members;
          state.textContent = 'Saved';
        } catch (e) { state.textContent = e.message; }
      });
    }, 700);
  };
  addEventListener('beforeunload', (e) => { if (state.textContent === 'Unsaved changes' || state.textContent === 'Saving…') e.preventDefault(); }, { once: true });

  const needId = async () => { if (!data.id) { clearTimeout(timer); await capi('client', { method: 'POST', body: JSON.stringify(data) }).then((o) => { data.id = o.id; history.replaceState(null, '', `#client/${o.id}`); }); } };
  const api = {
    upload: async (file, path) => {
      await needId();
      const res = await fetch(`/api/portal/admin/upload?id=${data.id}&path=${encodeURIComponent(path)}`, {
        method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream', Authorization: `Bearer ${ctx.pw()}` }, body: file,
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `Upload failed (${res.status})`);
      return out;
    },
    deleteFiles: (path) => capi('delete-files', { method: 'POST', body: JSON.stringify({ id: data.id, path }) }),
    invite: async (emails, message = "") => { await saving; await needId(); await capi('client', { method: 'POST', body: JSON.stringify(data) }); return capi('invite', { method: 'POST', body: JSON.stringify({ id: data.id, emails, message }) }); },
    notify: async (b) => { await saving; await needId(); await capi('client', { method: 'POST', body: JSON.stringify(data) }); return capi('notify', { method: 'POST', body: JSON.stringify({ id: data.id, ...b }) }); },
    digest: async (b) => { await needId(); return capi('digest', { method: 'POST', body: JSON.stringify({ id: data.id, ...b }) }); },
    importable: () => capi('importable', { headers: {} }),
    importItem: async (kind, itemId) => {
      await saving;
      if (!data.name.trim()) data.name = 'New client';
      await needId();
      await capi('client', { method: 'POST', body: JSON.stringify(data) });
      const out = await capi('import', { method: 'POST', body: JSON.stringify({ id: data.id, kind, itemId }) });
      if (out.client.name && out.client.name !== data.name) { data.name = out.client.name; name.value = data.name; }
      return out;
    },
    importPhases: (proposalId) => capi('import-phases', { method: 'POST', body: JSON.stringify({ id: data.id, proposalId }) }),
  };

  const name = h('input', { type: 'text', class: 'client-name', value: data.name, placeholder: 'Client name', 'aria-label': 'Client name',
    oninput: (e) => { data.name = e.target.value; save(); } });
  const portalLink = `${location.origin}/portal/`;
  const deleteClient = async () => {
    if (!confirm(`Delete ${data.name} and every file in their folder? Their proposals and documents stay.`)) return;
    await capi('delete', { method: 'POST', body: JSON.stringify({ id: data.id }) });
    location.hash = '#clients';
  };
  setFocus({
    crumb: data.name || 'New client',
    actions: [
      { icon: 'external', label: 'Open the client portal', href: portalLink },
      { icon: 'copy', label: 'Copy portal link', onclick: (e) => ctx.copyTip(portalLink, e.currentTarget) },
      data.id ? { icon: 'trash', label: 'Delete client', danger: true, onclick: deleteClient } : null,
    ],
  });
  const space = projectSpace({
    data, editable: true, onSave: save, api,
    title: h('div', { class: 'sp-name-row' }, name),
    status: state,
    menu: [
      { icon: 'external', label: 'Open the client portal', href: portalLink, external: true },
      { icon: 'copy', label: 'Copy portal link', onclick: () => navigator.clipboard?.writeText(portalLink) },
      data.id ? { icon: 'trash', label: 'Delete client', danger: true, onclick: deleteClient } : null,
    ].filter(Boolean),
  });
  document.body.classList.add('wide');
  ctx.app.replaceChildren(h('div', { class: 'client-page' }, space.el));
  if (!data.name) name.focus();
}
