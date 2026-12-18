// Client portal: client teams, magic-link sign-in, and each client's project space
// (timeline, documents, meetings, action items, links and a private folder of files).
//
// Andrew manages clients from the dashboard (/sign/admin/#clients) with the admin password.
// Clients sign in at /portal/ with a one-time email link and only ever see their own clients.
//
// Storage: Netlify Blobs store "portal"
//   clients/<id>.json        the client record (team, phases, events, actions, links, file list)
//   index/emails.json        { email: [clientId, …] } so a sign-in finds a person's clients
//   login/<sha256>.json      one-time sign-in links (15 minutes, single use)
//   session/<sha256>.json    client sessions (30 days), keyed by the hash of the cookie value
//   rl/<sha256(email)>.json  sign-in rate limit
//   files/<clientId>/<path>  folder files, served by portal-files.mjs at /portal/f/<clientId>/<path>
//
// Uses the same env vars as the other functions (ESIGN_ADMIN_PASSWORD, RESEND_API_KEY, ...).
import { getStore } from '@netlify/blobs';
import { portalStore, readCookie, emailIndex as loadIndex, clientSession, ownerCookieValue } from '../lib/portal.mjs';
import { env, sha256, newId, newToken, safeEqual, esc, sendEmail } from '../lib/esign.mjs';
import { appOrigin } from '../lib/origin.mjs';
import { inviteEmail, signInEmail, meetingEmail, presentationEmail, fmtDay } from '../lib/emails.mjs';
import { workDay, startDate } from '../lib/packages.mjs';
import { digestNotes } from '../lib/notes.mjs';

export const config = { path: '/api/portal/*' };

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...headers },
  });
const fail = (msg, status = 400) => json({ error: msg }, status);
const consistency = () => (process.env.NETLIFY_DEV === 'true' ? {} : { consistency: 'strong' });
const store = portalStore;
const proposals = () => getStore({ name: 'proposals', ...consistency() });
const esign = () => getStore({ name: 'esign', ...consistency() });

const isAdmin = (req) => {
  const pw = env('ESIGN_ADMIN_PASSWORD');
  return pw.length >= 12 && safeEqual((req.headers.get('authorization') || '').replace(/^Bearer /, ''), pw);
};
const validId = (id) => /^[a-f0-9]{18}$/.test(id || '');
const isEmail = (s) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s || '');
const str = (s, n) => String(s ?? '').trim().slice(0, n);
const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : '');
const isoDay = (d) => d.toISOString().slice(0, 10);
const cookie = readCookie;

// ---------- client records ----------
const loadClient = (id) => (validId(id) ? store().get(`clients/${id}.json`, { type: 'json' }) : null);
async function allClients() {
  const st = store();
  const { blobs } = await st.list({ prefix: 'clients/' });
  return (await Promise.all(blobs.map((b) => st.get(b.key, { type: 'json' })))).filter(Boolean);
}
async function saveClient(c) {
  c.updatedAt = new Date().toISOString();
  await store().setJSON(`clients/${c.id}.json`, c);
}
/** Rebuilds the email → clients index from every client record. */
async function reindex() {
  const idx = {};
  for (const c of await allClients()) for (const m of c.members) (idx[m.email] ||= []).push(c.id);
  await store().setJSON('index/emails.json', idx);
  return idx;
}
const emailIndex = () => loadIndex(reindex);

// Rich text from the phase and meeting editors: a small allow-list of tags, links only to http(s) and mailto.
const TAGS = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'a', 'ul', 'ol', 'li', 'h3', 'h4', 'blockquote', 'code', 'pre', 'div']);
function cleanHtml(html, max = 40000) {
  return String(html || '').slice(0, max)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|svg|math|template|noscript)[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (m, tag, attrs) => {
      tag = tag.toLowerCase();
      if (!TAGS.has(tag)) return '';
      if (m.startsWith('</')) return `</${tag}>`;
      if (tag === 'a') {
        const href = /href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
        const u = (href?.[2] ?? href?.[3] ?? href?.[4] ?? '').replace(/&amp;/g, '&').trim();
        return /^(https?:\/\/|mailto:|\/)/i.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">` : '<a>';
      }
      return `<${tag}>`;
    });
}
const cleanUrl = (u) => { const s = str(u, 1000); return /^(https?:\/\/|\/)/i.test(s) ? s : ''; };
const cleanLinks = (list, n = 40) => (Array.isArray(list) ? list : []).slice(0, n)
  .map((l) => ({ id: str(l.id, 20).replace(/\W/g, '') || newId(), label: str(l.label, 160), url: cleanUrl(l.url) }))
  .filter((l) => l.url);

/** Shapes what the dashboard sends into a client record. Files and proposal links are kept from the stored copy. */
function cleanClient(d, prev) {
  const members = [];
  for (const m of Array.isArray(d.members) ? d.members.slice(0, 30) : []) {
    const email = str(m.email, 200).toLowerCase();
    if (!isEmail(email) || members.some((x) => x.email === email)) continue;
    const old = prev?.members?.find((x) => x.email === email);
    members.push({ email, name: str(m.name, 120), invitedAt: old?.invitedAt, lastSignIn: old?.lastSignIn });
  }
  const c = {
    ...(prev || {}),
    name: str(d.name, 160),
    members,
    phases: (Array.isArray(d.phases) ? d.phases : []).slice(0, 60).map((p) => ({
      id: str(p.id, 20).replace(/\W/g, '') || newId(), name: str(p.name, 160) || 'Untitled phase',
      start: day(p.start), end: day(p.end) || day(p.start), status: ['planned', 'active', 'done'].includes(p.status) ? p.status : 'planned',
      summary: cleanHtml(p.summary), links: cleanLinks(p.links, 30),
    })).filter((p) => p.start).map((p) => (p.end < p.start ? { ...p, end: p.start } : p)),
    events: (Array.isArray(d.events) ? d.events : []).slice(0, 200).map((e) => ({
      id: str(e.id, 20).replace(/\W/g, '') || newId(), date: day(e.date), time: /^\d{2}:\d{2}$/.test(e.time || '') ? e.time : '',
      kind: ['meeting', 'update', 'milestone'].includes(e.kind) ? e.kind : 'meeting',
      title: str(e.title, 200), link: cleanUrl(e.link), notes: cleanHtml(e.notes), transcript: str(e.transcript, 60000),
    })).filter((e) => e.date && e.title),
    actions: (Array.isArray(d.actions) ? d.actions : []).slice(0, 200).map((a) => ({
      id: str(a.id, 20).replace(/\W/g, '') || newId(), text: str(a.text, 400), due: day(a.due),
      owner: a.owner === 'andrew' ? 'andrew' : 'client', eventId: str(a.eventId, 20).replace(/\W/g, ''), done: !!a.done, doneAt: a.done ? str(a.doneAt, 40) || new Date().toISOString() : '',
    })).filter((a) => a.text),
    links: cleanLinks(d.links, 60),
    proposalIds: (Array.isArray(d.proposalIds) ? d.proposalIds : prev?.proposalIds || []).filter(validId).slice(0, 100),
    docIds: (Array.isArray(d.docIds) ? d.docIds : prev?.docIds || []).filter(validId).slice(0, 100),
  };
  if (!c.name) throw new Error('Add a client name.');
  return c;
}

/**
 * Links proposals to clients. A proposal belongs to the client whose team includes its client's email;
 * a proposal from someone new starts a new client named after their company. Safe to run any time.
 */
async function syncFromProposals() {
  const st = proposals();
  const { blobs } = await st.list();
  const props = (await Promise.all(blobs.filter((b) => /^[a-f0-9]{18}\.json$/.test(b.key)).map((b) => st.get(b.key, { type: 'json' })))).filter(Boolean)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const clients = await allClients();
  const linked = new Set(clients.flatMap((c) => c.proposalIds || []));
  const changed = new Set();
  for (const p of props) {
    if (linked.has(p.id) || p.status === 'draft' && p.source === 'inquiry') continue;
    const email = (p.client.email || '').toLowerCase();
    const company = (p.client.company || '').trim();
    let c = clients.find((x) => x.members.some((m) => m.email === email))
      || (company && clients.find((x) => x.name.toLowerCase() === company.toLowerCase()));
    if (!c) {
      c = { id: newId(), name: company || p.client.name, members: [], phases: [], events: [], actions: [], links: [], files: [], proposalIds: [], createdAt: new Date().toISOString() };
      clients.push(c);
    }
    if (isEmail(email) && !c.members.some((m) => m.email === email)) c.members.push({ email, name: p.client.name });
    c.proposalIds.push(p.id);
    linked.add(p.id);
    changed.add(c);
  }
  for (const c of changed) await saveClient(c);
  if (changed.size) await reindex();
  return { clients, props };
}

/** The proposals and signing documents that belong to a client, with the private links their team uses. */
async function documentsFor(c, origin, admin) {
  const ps = (await Promise.all((c.proposalIds || []).map((id) => proposals().get(`${id}.json`, { type: 'json' })))).filter(Boolean)
    .filter((p) => admin || p.status !== 'draft');
  const out = [];
  for (const p of ps) {
    out.push({
      kind: 'proposal', id: p.id, title: p.title, status: p.status, at: p.sentAt || p.createdAt, acceptedAt: p.acceptedAt,
      url: `${origin}/proposal/?p=${p.id}&t=${p.token}`, timeline: admin ? p.timeline : undefined,
      start: admin ? p.inquiry?.start || '' : undefined,
    });
    if (p.signDocId) {
      const d = await esign().get(`${p.signDocId}/meta.json`, { type: 'json' }).catch(() => null);
      if (d && (admin || d.status !== 'draft')) out.push({
        kind: 'agreement', id: d.id, title: d.title, status: d.status, at: d.emailedAt || d.createdAt, completedAt: d.completedAt,
        url: `${origin}/sign/?d=${d.id}&t=${d.token}`, pdf: `${origin}/api/esign/pdf?d=${d.id}&t=${d.token}&download=1`,
      });
    }
  }
  for (const id of c.docIds || []) {
    const d = await esign().get(`${id}/meta.json`, { type: 'json' }).catch(() => null);
    if (d && (admin || d.status !== 'draft') && !out.some((x) => x.id === d.id)) out.push({
      kind: 'agreement', id: d.id, title: d.title, status: d.status, at: d.emailedAt || d.createdAt, completedAt: d.completedAt,
      url: `${origin}/sign/?d=${d.id}&t=${d.token}`, pdf: `${origin}/api/esign/pdf?d=${d.id}&t=${d.token}&download=1`,
    });
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

const fileView = (c) => (c.files || []).map(({ path, size, type, uploadedAt }) => ({ path, size, type, uploadedAt, url: `/portal/f/${c.id}/${path.split('/').map(encodeURIComponent).join('/')}` }));

// ---------- sessions ----------
const SESSION_DAYS = 30;
const sessionCookie = (token, maxAge) => `pl_s=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const session = (req) => clientSession(req, reindex);

async function requestLink(req, context) {
  const b = await req.json().catch(() => ({}));
  const email = str(b.email, 200).toLowerCase();
  if (!isEmail(email)) return fail('Enter a valid email address.');
  const done = json({ ok: true }); // Same answer whether or not the email belongs to a client.
  const idx = await emailIndex();
  if (!idx[email]?.length) return done;
  const st = store(), rlKey = `rl/${sha256(email)}.json`;
  const recent = ((await st.get(rlKey, { type: 'json' })) || []).filter((t) => Date.now() - t < 3600_000);
  if (recent.length >= 5) return done;
  await st.setJSON(rlKey, [...recent, Date.now()]);
  await emailLink(appOrigin(req), email, false);
  return done;
}

// Branded emails go out from Andrew's own domain; replies come back to him.
const brandFrom = () => env('PORTAL_FROM_EMAIL', 'Andrew Daniels <hello@mail.andrewdaniels.design>');
const replyTo = () => env('PORTAL_REPLY_TO', 'Andrew Daniels <hello@andrewdaniels.design>');
const firstNames = (members) => members.map((m) => (m.name || m.email.split('@')[0]).trim().split(/\s+/)[0]);

/** Emails a one-time sign-in link. `invite` sends the branded portal invite with the project's timeline. */
async function emailLink(origin, email, invite, client = null, note = '') {
  const token = newToken();
  await store().setJSON(`login/${sha256(token)}.json`, { email, exp: new Date(Date.now() + (invite ? 7 * 864e5 : 15 * 60_000)).toISOString() });
  const url = `${origin}/portal/?login=${token}${invite && client?.name ? `&project=${encodeURIComponent(client.name)}` : ''}`;
  let m;
  if (invite && client) {
    const me = client.members.find((x) => x.email === email);
    const phases = (client.phases || []).filter((x) => x.start).map((x) => ({ name: x.name, start: x.start, end: x.end || x.start, status: x.status }));
    const starts = phases.map((x) => x.start).sort(), ends = phases.map((x) => x.end).sort();
    const kick = (client.events || []).filter((e) => e.kind === 'meeting').sort((a, b) => a.date.localeCompare(b.date));
    const kickoff = (kick.find((e) => /kick/i.test(e.title)) || kick[0])?.date;
    const others = client.members.filter((x) => x.email !== email).slice(0, 3).map((x) => x.name || x.email);
    m = inviteEmail({ name: me?.name || '', clientName: client.name, phases, start: starts[0], end: ends[ends.length - 1], kickoff, url, others, email, note });
  } else m = signInEmail({ url, email });
  await sendEmail({ to: email, from: brandFrom(), replyTo: replyTo(), subject: m.subject, html: m.html, text: m.text });
}

/** "2026-01-08" + "10:00" in a time zone, as a UTC ISO string. */
function zonedISO(date, time, timeZone) {
  const guess = new Date(`${date}T${time}:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(guess).map((x) => [x.type, x.value]));
  const asZone = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return new Date(guess.getTime() - (asZone - guess.getTime())).toISOString();
}

/**
 * Andrew sends a branded email to the client's team:
 *   kind "meeting":      { eventId } a new meeting with Join, Add to calendar and an .ics file
 *   kind "presentation": { path } a presentation folder with its share image and open action items
 */
async function adminNotify(req) {
  const b = await req.json().catch(() => ({}));
  const c = await loadClient(b.id);
  if (!c) return fail('Not found.', 404);
  const emails = (Array.isArray(b.emails) && b.emails.length ? b.emails : c.members.map((m) => m.email)).map((e) => String(e).toLowerCase()).filter(isEmail);
  if (!emails.length) return fail('Add someone to the team first.');
  const origin = appOrigin(req), note = str(b.message, 1000), portalUrl = `${origin}/portal/?project=${encodeURIComponent(c.name)}`;
  const people = emails.map((e) => c.members.find((m) => m.email === e) || { email: e, name: '' });
  const tz = env('PORTAL_TIME_ZONE', 'America/Chicago');
  let build;
  if (b.kind === 'meeting') {
    const e = (c.events || []).find((x) => x.id === b.eventId);
    if (!e) return fail('That meeting is gone. Reload and try again.', 404);
    if (!e.time) return fail('Add a time to the meeting first.');
    const startISO = zonedISO(e.date, e.time, tz);
    const mins = Math.min(Math.max(parseInt(b.minutes, 10) || 30, 15), 240);
    const endISO = new Date(Date.parse(startISO) + mins * 60_000).toISOString();
    const where = !e.link ? 'Details to follow' : /meet\.google/.test(e.link) ? 'Google Meet' : /zoom\./.test(e.link) ? 'Zoom' : 'Video call';
    build = () => meetingEmail({ title: e.title, note, startISO, endISO, timeZone: tz, where, joinUrl: e.link || '', who: firstNames(people), portalUrl });
  } else if (b.kind === 'presentation') {
    const folder = String(b.path || '').split('/')[0];
    const files = c.files || [];
    if (!folder || !files.some((f) => f.path === `${folder}/index.html`)) return fail('That presentation is gone. Reload and try again.', 404);
    const base = `${origin}/portal/f/${c.id}/${encodeURIComponent(folder)}/`;
    const coverUrl = files.some((f) => f.path === `${folder}/_cover.png`) ? `${base}_cover.png` : '';
    const today = new Date().toLocaleDateString('en-CA', { timeZone: tz });
    const meeting = (c.events || []).find((x) => x.kind === 'meeting' && x.date === today);
    const next = (c.actions || []).filter((a) => !a.done).sort((x, y) => (x.due || '9').localeCompare(y.due || '9')).slice(0, 3)
      .map((a) => [a.due ? `By ${fmtDay(a.due)}` : a.owner === 'andrew' ? 'On my side' : 'On your side', a.text, '']);
    const deckTitle = folder.replace(/[-_]+/g, ' ').replace(/^./, (x) => x.toUpperCase());
    build = (person) => presentationEmail({ name: person.name || '', meetingTitle: meeting?.title || '', deckTitle, clientName: c.name, deckUrl: base, coverUrl, portalUrl, next, note });
  } else return fail('Unknown email type.');
  for (const person of people) {
    const m = build(person);
    await sendEmail({ to: person.email, from: brandFrom(), replyTo: replyTo(), subject: m.subject, html: m.html, text: m.text, attachments: m.attachments });
  }
  return json({ ok: true, sent: people.map((x) => x.email) });
}

/** Pasted meeting notes -> summary HTML and suggested action items. Nothing is saved here. */
async function adminDigest(req) {
  const b = await req.json().catch(() => ({}));
  const c = validId(b.id) ? await loadClient(b.id) : null;
  try {
    return json(await digestNotes(b.text, { date: day(b.date), title: str(b.title, 200), client: c?.name || '' }));
  } catch (err) {
    console.error('digest', err);
    return fail(err.status ? 'Couldn\u2019t read the notes right now. Try again in a minute.' : err.message, 400);
  }
}

async function verify(req) {
  const b = await req.json().catch(() => ({}));
  const token = str(b.token, 100);
  if (!token) return fail('This sign-in link is invalid.');
  const st = store(), key = `login/${sha256(token)}.json`;
  const l = await st.get(key, { type: 'json' });
  if (!l || Date.parse(l.exp) < Date.now()) return fail('This sign-in link has expired or was already used. Enter your email to get a new one.', 410);
  await st.delete(key);
  const t = newToken();
  await st.setJSON(`session/${sha256(t)}.json`, { email: l.email, at: new Date().toISOString(), exp: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString() });
  const idx = await emailIndex();
  for (const id of idx[l.email] || []) {
    const c = await loadClient(id);
    const m = c?.members.find((x) => x.email === l.email);
    if (m) { m.lastSignIn = new Date().toISOString(); await saveClient(c); }
  }
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(t, SESSION_DAYS * 86400) });
}

async function logout(req) {
  const t = cookie(req, 'pl_s');
  if (t) await store().delete(`session/${sha256(t)}.json`).catch(() => {});
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}

async function me(req) {
  const s = await session(req);
  if (!s) return fail('Not signed in.', 401);
  const clients = (await Promise.all(s.clientIds.map(loadClient))).filter(Boolean).map((c) => ({ id: c.id, name: c.name }));
  return json({ email: s.email, clients });
}

/** What a client's team sees. */
async function clientView(req, q) {
  const s = await session(req);
  if (!s) return fail('Not signed in.', 401);
  const id = q.get('id');
  if (!s.clientIds.includes(id)) return fail('Not found.', 404);
  const c = await loadClient(id);
  if (!c) return fail('Not found.', 404);
  return json({
    id: c.id, name: c.name, email: s.email, members: c.members.map(({ email, name }) => ({ email, name })),
    phases: c.phases, events: c.events.map(({ transcript, ...e }) => e), actions: c.actions, links: c.links, files: fileView(c),
    documents: await documentsFor(c, appOrigin(req), false),
    owner: env('ESIGN_SENDER_NAME', 'Andrew Daniels'),
  });
}

/** A client ticks off one of their action items. */
async function toggleAction(req) {
  const s = await session(req);
  if (!s) return fail('Not signed in.', 401);
  const b = await req.json().catch(() => ({}));
  if (!s.clientIds.includes(b.clientId)) return fail('Not found.', 404);
  const c = await loadClient(b.clientId);
  const a = c?.actions.find((x) => x.id === b.actionId);
  if (!a || a.owner !== 'client') return fail('Not found.', 404);
  a.done = !!b.done; a.doneAt = a.done ? new Date().toISOString() : ''; a.doneBy = a.done ? s.email : '';
  await saveClient(c);
  return json({ ok: true, action: a });
}

// ---------- admin ----------
async function adminList() {
  const { clients } = await syncFromProposals();
  return json(clients.sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({
    id: c.id, name: c.name, members: c.members, proposals: (c.proposalIds || []).length, files: (c.files || []).length,
    phases: c.phases.length, next: c.events.filter((e) => e.date >= isoDay(new Date())).sort((a, b) => a.date.localeCompare(b.date))[0] || null,
    updatedAt: c.updatedAt || c.createdAt,
  })));
}

async function adminGet(req, q) {
  const c = await loadClient(q.get('id'));
  if (!c) return fail('Not found.', 404);
  return json({ ...c, files: fileView(c), documents: await documentsFor(c, appOrigin(req), true) });
}

async function adminSave(req) {
  const b = await req.json().catch(() => ({}));
  const prev = b.id ? await loadClient(b.id) : null;
  if (b.id && !prev) return fail('Not found.', 404);
  let c;
  try { c = cleanClient(b, prev); } catch (e) { return fail(e.message); }
  if (!prev) Object.assign(c, { id: newId(), files: [], proposalIds: c.proposalIds || [], createdAt: new Date().toISOString() });
  await saveClient(c);
  await reindex();
  return json({ ...c, files: fileView(c) });
}

async function adminDelete(req) {
  const b = await req.json().catch(() => ({}));
  const c = await loadClient(b.id);
  if (!c) return fail('Not found.', 404);
  const st = store();
  for (const f of c.files || []) await st.delete(`files/${c.id}/${f.path}`).catch(() => {});
  await st.delete(`clients/${c.id}.json`);
  await reindex();
  return json({ ok: true });
}

async function adminInvite(req) {
  const b = await req.json().catch(() => ({}));
  const c = await loadClient(b.id);
  if (!c) return fail('Not found.', 404);
  const emails = (Array.isArray(b.emails) && b.emails.length ? b.emails : c.members.map((m) => m.email)).map((e) => String(e).toLowerCase());
  const targets = c.members.filter((m) => emails.includes(m.email));
  if (!targets.length) return fail('Add someone to the team first.');
  const origin = appOrigin(req);
  const note = str(b.message, 1000);
  for (const m of targets) { await emailLink(origin, m.email, true, c, note); m.invitedAt = new Date().toISOString(); }
  await saveClient(c);
  return json({ ok: true, invited: targets.map((m) => m.email), members: c.members });
}

// Folder uploads: one file per request (the dashboard sends a folder file by file).
const MAX_FILE = 5.5 * 1024 * 1024;
const cleanPath = (p) => String(p || '').replace(/\\/g, '/').split('/').map((s) => s.trim()).filter((s) => s && s !== '.' && s !== '..')
  .map((s) => s.replace(/[^\w .()+@-]/g, '_').slice(0, 120)).join('/').slice(0, 400);
async function adminUpload(req, q) {
  const c = await loadClient(q.get('id'));
  if (!c) return fail('Not found.', 404);
  const path = cleanPath(q.get('path'));
  if (!path) return fail('Missing file path.');
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > MAX_FILE) return fail(`${path} is over 5.5 MB.`, 413);
  if ((c.files || []).length >= 1000 && !c.files.some((f) => f.path === path)) return fail('This folder is full (1,000 files).');
  const type = (req.headers.get('content-type') || 'application/octet-stream').split(';')[0].slice(0, 100);
  await store().set(`files/${c.id}/${path}`, bytes, { metadata: { type } });
  c.files = [...(c.files || []).filter((f) => f.path !== path), { path, size: bytes.byteLength, type, uploadedAt: new Date().toISOString() }]
    .sort((a, b) => a.path.localeCompare(b.path));
  await saveClient(c);
  return json({ ok: true, files: fileView(c) });
}
async function adminDeleteFiles(req) {
  const b = await req.json().catch(() => ({}));
  const c = await loadClient(b.id);
  if (!c) return fail('Not found.', 404);
  const prefix = cleanPath(b.path);
  if (!prefix) return fail('Missing path.');
  const gone = (c.files || []).filter((f) => f.path === prefix || f.path.startsWith(prefix + '/'));
  for (const f of gone) await store().delete(`files/${c.id}/${f.path}`).catch(() => {});
  c.files = c.files.filter((f) => !gone.includes(f));
  await saveClient(c);
  return json({ ok: true, files: fileView(c) });
}

/** A short-lived cookie that lets Andrew's browser open client files at /portal/f/. */
function adminFileCookie() {
  const exp = Date.now() + 12 * 3600_000;
  return json({ ok: true }, 200, { 'Set-Cookie': `pl_o=${ownerCookieValue(exp)}; Path=/portal/f/; HttpOnly; Secure; SameSite=Lax; Max-Age=${12 * 3600}` });
}

/** Turns an accepted proposal's timeline ("Day 1", "Days 3–4", "2 weeks") into dated phases. */
function phasesFromProposal(p, from) {
  const start = from ? new Date(from + 'T00:00:00Z') : startDate(new Date(p.acceptedAt || Date.now()));
  let cursor = 1;
  return (p.timeline || []).map((r) => {
    const d = r.duration || '';
    let a, b;
    const m = /days?\s*(\d+)\s*(?:[–-]\s*(\d+))?/i.exec(d);
    if (/^\s*days?\s*\d/i.test(d) && m) { a = +m[1]; b = +(m[2] || m[1]); }
    else {
      const n = /(\d+(?:\.\d+)?)\s*(week|wk|day|month)/i.exec(d);
      const len = n ? Math.max(1, Math.round(+n[1] * (/^w/i.test(n[2]) ? 5 : /^m/i.test(n[2]) ? 21 : 1))) : 5;
      a = cursor; b = cursor + len - 1;
    }
    cursor = b + 1;
    return { id: newId(), name: r.phase, start: isoDay(workDay(start, a)), end: isoDay(workDay(start, b)), status: 'planned', summary: r.detail ? `<p>${esc(r.detail)}</p>` : '', links: [] };
  });
}
async function adminImportPhases(req) {
  const b = await req.json().catch(() => ({}));
  const c = await loadClient(b.id);
  if (!c) return fail('Not found.', 404);
  if (!(c.proposalIds || []).includes(b.proposalId)) return fail('That proposal is not linked to this client.');
  const p = await proposals().get(`${b.proposalId}.json`, { type: 'json' });
  if (!p?.timeline?.length) return fail('That proposal has no timeline.');
  return json({ phases: phasesFromProposal(p, day(b.start) || p.inquiry?.start) });
}

/** Every proposal and signing document, with who it's for and which client it's linked to, for the Import picker. */
async function adminImportable() {
  const { clients, props } = await syncFromProposals();
  const owner = (kind, id) => { const c = clients.find((x) => (kind === 'proposal' ? x.proposalIds : x.docIds || []).includes(id)); return c ? { id: c.id, name: c.name } : null; };
  const st = esign();
  const { blobs } = await st.list();
  const docs = (await Promise.all(blobs.filter((b) => b.key.endsWith('/meta.json')).map((b) => st.get(b.key, { type: 'json' })))).filter(Boolean);
  const fromProposal = new Set(props.map((p) => p.signDocId).filter(Boolean));
  const items = [
    ...props.map((p) => ({ kind: 'proposal', id: p.id, title: p.title, status: p.status, at: p.sentAt || p.createdAt,
      who: { name: p.client?.name || '', email: p.client?.email || '', company: p.client?.company || '' }, phases: (p.timeline || []).length, client: owner('proposal', p.id) })),
    ...docs.filter((d) => !fromProposal.has(d.id)).map((d) => ({ kind: 'document', id: d.id, title: d.title, status: d.status, at: d.emailedAt || d.createdAt,
      who: { name: d.signer?.name || '', email: d.signer?.email || '', company: '' }, phases: 0, client: owner('document', d.id) })),
  ];
  return json(items.sort((a, b) => String(b.at).localeCompare(String(a.at))));
}

/** Links a proposal or document to a client (moving it from any other client), adds its contact to the team,
 *  names an unnamed client after the company, and returns the proposal's timeline as dated phases. */
async function adminImport(req) {
  const b = await req.json().catch(() => ({}));
  const c = await loadClient(b.id);
  if (!c) return fail('Not found.', 404);
  if (!validId(b.itemId) || !['proposal', 'document'].includes(b.kind)) return fail('Pick a proposal or document.');
  let who, phases = [];
  if (b.kind === 'proposal') {
    const p = await proposals().get(`${b.itemId}.json`, { type: 'json' });
    if (!p) return fail('That proposal is gone.', 404);
    who = { name: p.client?.name || '', email: (p.client?.email || '').toLowerCase(), company: (p.client?.company || '').trim() };
    if (p.timeline?.length) phases = phasesFromProposal(p, p.inquiry?.start);
  } else {
    const d = await esign().get(`${b.itemId}/meta.json`, { type: 'json' });
    if (!d) return fail('That document is gone.', 404);
    who = { name: d.signer?.name || '', email: (d.signer?.email || '').toLowerCase(), company: '' };
  }
  const key = b.kind === 'proposal' ? 'proposalIds' : 'docIds';
  for (const other of await allClients()) {
    if (other.id !== c.id && (other[key] || []).includes(b.itemId)) { other[key] = other[key].filter((x) => x !== b.itemId); await saveClient(other); }
  }
  c[key] = [...new Set([...(c[key] || []), b.itemId])];
  if (isEmail(who.email) && !c.members.some((m) => m.email === who.email)) c.members.push({ email: who.email, name: who.name });
  if (!c.name.trim() || /^new client$/i.test(c.name.trim())) c.name = who.company || who.name || c.name;
  await saveClient(c);
  await reindex();
  return json({ client: { ...c, files: fileView(c), documents: await documentsFor(c, appOrigin(req), true) }, phases });
}

export default async (req, context) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/portal\/?/, '');
  const q = url.searchParams;
  try {
    if (req.method === 'POST' && route === 'request') return await requestLink(req, context);
    if (req.method === 'POST' && route === 'verify') return await verify(req);
    if (req.method === 'POST' && route === 'logout') return await logout(req);
    if (req.method === 'GET' && route === 'me') return await me(req);
    if (req.method === 'GET' && route === 'client') return await clientView(req, q);
    if (req.method === 'POST' && route === 'action') return await toggleAction(req);

    if (env('ESIGN_ADMIN_PASSWORD').length < 12) return fail('ESIGN_ADMIN_PASSWORD is missing or too short on this deploy.', 503);
    if (!isAdmin(req)) return fail('Wrong password.', 401);
    if (req.method === 'GET' && route === 'admin/clients') return await adminList();
    if (req.method === 'GET' && route === 'admin/client') return await adminGet(req, q);
    if (req.method === 'POST' && route === 'admin/client') return await adminSave(req);
    if (req.method === 'POST' && route === 'admin/delete') return await adminDelete(req);
    if (req.method === 'POST' && route === 'admin/invite') return await adminInvite(req);
    if (req.method === 'POST' && route === 'admin/notify') return await adminNotify(req);
    if (req.method === 'POST' && route === 'admin/digest') return await adminDigest(req);
    if (req.method === 'POST' && route === 'admin/upload') return await adminUpload(req, q);
    if (req.method === 'POST' && route === 'admin/delete-files') return await adminDeleteFiles(req);
    if (req.method === 'POST' && route === 'admin/file-cookie') return adminFileCookie();
    if (req.method === 'POST' && route === 'admin/import-phases') return await adminImportPhases(req);
    if (req.method === 'GET' && route === 'admin/importable') return await adminImportable();
    if (req.method === 'POST' && route === 'admin/import') return await adminImport(req);
    return fail('Not found.', 404);
  } catch (e) {
    console.error(e);
    return fail(e.message || 'Something went wrong.', 500);
  }
};
