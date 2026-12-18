// Proposals: Andrew writes one (from chat, via the admin API), the client reads it on a private
// link, comments on sections and accepts it. Accepting turns it into an SOW, attached to the MSA,
// as a signing document that waits for Andrew's countersignature in /sign/admin/.
//
// Uses the same env vars as esign.mjs (ESIGN_ADMIN_PASSWORD, ESIGN_SENDER_EMAIL, RESEND_API_KEY, ...).
import { getStore } from '@netlify/blobs';
import { env, newId, newToken, safeEqual, esc, sendEmail, emailShell, button, createSignDoc, fmtDate } from '../lib/esign.mjs';
import { buildSow, money } from '../lib/sow.mjs';
import { packageById, priceLabel, SCOPES, startDate, schedule } from '../lib/packages.mjs';
import { inquiryEmail } from '../lib/emails.mjs';
import { appOrigin } from '../lib/origin.mjs';

export const config = { path: '/api/proposals/*' };

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
const fail = (msg, status = 400) => json({ error: msg }, status);
// Strong reads need Netlify's edge; the local `netlify dev` blob store doesn't support them.
const consistency = () => (process.env.NETLIFY_DEV === 'true' ? {} : { consistency: 'strong' });
const store = () => getStore({ name: 'proposals', ...consistency() });
const esignStore = () => getStore({ name: 'esign', ...consistency() });
const sender = () => {
  const email = env('ESIGN_SENDER_EMAIL');
  if (!email) throw new Error('ESIGN_SENDER_EMAIL is not set.');
  return { name: env('ESIGN_SENDER_NAME', 'Andrew Daniels'), email };
};
const isAdmin = (req) => {
  const pw = env('ESIGN_ADMIN_PASSWORD');
  return pw.length >= 12 && safeEqual((req.headers.get('authorization') || '').replace(/^Bearer /, ''), pw);
};
const who = (req, context) => ({
  ip: context?.ip || req.headers.get('x-nf-client-connection-ip') || '',
  ua: (req.headers.get('user-agent') || '').slice(0, 200),
});
const validId = (id) => /^[a-f0-9]{18}$/.test(id || '');
const save = (p) => store().setJSON(`${p.id}.json`, p);
async function load(id, token) {
  if (!validId(id)) return null;
  const p = await store().get(`${id}.json`, { type: 'json' });
  return p && (token === undefined || safeEqual(token, p.token)) ? p : null;
}
const link = (origin, p) => `${origin}/proposal/?p=${p.id}&t=${p.token}`;
const isEmail = (s) => /^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$/.test(s || '');

// ---------- shape ----------
const str = (s, n) => String(s ?? '').trim().slice(0, n);
const IMG_URL = /^(\/media\/[\w./-]+\.(?:webp|png|jpe?g|gif|avif)|\/api\/proposals\/image\?k=[a-f0-9]{18})$/;
function clean(d) {
  const c = d.client || {}, a = d.agreement || {};
  const client = {
    name: str(c.name, 120), email: str(c.email, 200).toLowerCase(), company: str(c.company, 160),
    title: str(c.title, 120), legalName: str(c.legalName, 200), entity: str(c.entity, 200), address: str(c.address, 300),
  };
  const whole = (v, min, max, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : dflt; };
  const agreement = {
    revisions: whole(a.revisions, 0, 10, 2),
    hourlyRate: whole(a.hourlyRate, 1, 10000, 150),
    outOfScope: str(a.outOfScope, 2000),
    clientInputs: str(a.clientInputs, 2000),
    specificTerms: str(a.specificTerms, 6000),
  };
  const p = {
    title: str(d.title, 160),
    subtitle: str(d.subtitle, 300),
    templateId: str(d.templateId, 40).replace(/[^\w-]/g, ''),
    client,
    intro: str(d.intro, 4000),
    sections: (Array.isArray(d.sections) ? d.sections : []).slice(0, 30)
      .map((s, i) => ({ id: str(s.id, 40).replace(/[^\w-]/g, '') || `s${i + 1}`, heading: str(s.heading, 160), body: str(s.body, 12000) }))
      .filter((s) => s.heading || s.body),
    timeline: (Array.isArray(d.timeline) ? d.timeline : []).slice(0, 30)
      .map((r) => ({ phase: str(r.phase, 120), duration: str(r.duration, 60), detail: str(r.detail, 600) })).filter((r) => r.phase),
    pricing: {
      currency: /^[A-Z]{3}$/.test(d.pricing?.currency || '') ? d.pricing.currency : 'USD',
      items: (Array.isArray(d.pricing?.items) ? d.pricing.items : []).slice(0, 40)
        .map((i) => ({ item: str(i.item, 160), detail: str(i.detail, 600), amount: Math.round((Number(i.amount) || 0) * 100) / 100 })).filter((i) => i.item),
      terms: str(d.pricing?.terms, 4000),
    },
    validUntil: /^\d{4}-\d{2}-\d{2}$/.test(d.validUntil || '') ? d.validUntil : '',
    agreement,
    // Past work shown at the end of the proposal: a title, a short description and up to four images,
    // either from the portfolio (/media/...) or uploaded here (/api/proposals/image?k=...).
    caseStudies: (Array.isArray(d.caseStudies) ? d.caseStudies : []).slice(0, 8).map((c) => ({
      title: str(c.title, 160), description: str(c.description, 700),
      link: /^\/projects\/[\w-]+\/?$/.test(c.link || '') ? c.link : '',
      images: (Array.isArray(c.images) ? c.images : []).filter((u) => IMG_URL.test(u || '')).slice(0, 4),
    })).filter((c) => c.title || c.images.length),
  };
  if (!p.title) throw new Error('Add a title.');
  if (!client.name) throw new Error("Add the client's name.");
  if (!isEmail(client.email)) throw new Error("Add the client's email.");
  return p;
}
/**
 * Proposal templates Andrew edits in the dashboard. Stored as one list; until he saves one,
 * the dashboard uses the defaults in public/sign/admin/templates.js.
 */
function cleanTemplate(t, i) {
  const base = clean({ ...t, client: { name: 'x', email: 'x@example.com' }, title: t.title || t.name || 'x',
    pricing: { items: t.items, terms: t.terms }, agreement: { outOfScope: t.outOfScope } });
  const name = str(t.name, 80) || base.title;
  return {
    id: str(t.id, 40).replace(/[^\w-]/g, '') || `t${Date.now().toString(36)}${i}`,
    name, blurb: str(t.blurb, 200),
    title: str(t.title, 160), subtitle: base.subtitle, intro: base.intro,
    sections: base.sections.map(({ heading, body }) => ({ heading, body })),
    timeline: base.timeline,
    items: base.pricing.items.map(({ item, detail, amount }) => (amount ? { item, detail, amount } : { item, detail })),
    terms: base.pricing.terms, outOfScope: base.agreement.outOfScope, caseStudies: base.caseStudies,
    updatedAt: str(t.updatedAt, 40),
  };
}
async function getTemplates() {
  return json({ templates: (await store().get('templates.json', { type: 'json' }))?.templates || null });
}
async function saveTemplates(req) {
  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.templates) || body.templates.length > 40) return fail('Send the list of templates.');
  const templates = body.templates.map(cleanTemplate);
  if (new Set(templates.map((t) => t.id)).size !== templates.length) return fail('Two templates share an id.');
  await store().setJSON('templates.json', { templates, savedAt: new Date().toISOString() });
  return json({ templates });
}

/** Plain-language summary of what changed between two versions of a proposal. */
function diff(a, b) {
  const out = [], same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  if (a.title !== b.title) out.push('Changed the title');
  if (a.subtitle !== b.subtitle) out.push('Changed the summary');
  if (a.intro !== b.intro) out.push('Updated Overview');
  const before = new Map(a.sections.map((s) => [s.id, s])), after = new Map(b.sections.map((s) => [s.id, s]));
  for (const s of b.sections) {
    const old = before.get(s.id);
    if (!old) out.push(`Added ${s.heading}`);
    else if (old.heading !== s.heading || old.body !== s.body) out.push(`Updated ${s.heading}`);
  }
  for (const s of a.sections) if (!after.has(s.id)) out.push(`Removed ${s.heading}`);
  if (!same(a.timeline, b.timeline)) out.push('Updated the timeline');
  const sum = (p) => p.pricing.items.reduce((n, i) => n + i.amount, 0);
  if (sum(a) !== sum(b)) out.push(`Investment changed from ${money(sum(a), a.pricing.currency)} to ${money(sum(b), b.pricing.currency)}`);
  else if (!same(a.pricing.items, b.pricing.items)) out.push('Updated the pricing breakdown');
  if (a.pricing.terms !== b.pricing.terms) out.push('Updated payment terms');
  if (a.validUntil !== b.validUntil && b.validUntil) out.push(`Valid until ${fmtDate(b.validUntil + 'T12:00:00Z')}`);
  if (!same(a.client, b.client)) out.push('Updated client details');
  if (!same(a.agreement || {}, b.agreement || {})) out.push('Updated agreement terms');
  if (!same(a.caseStudies || [], b.caseStudies || [])) out.push('Updated the selected work');
  return out;
}

/** What the client may do on the proposal page. Proposals saved before these existed allow everything. */
const settings = (p) => ({ accept: true, comments: true, signature: true, ...(p.settings || {}) });
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

const publicView = (p) => ({
  id: p.id, status: p.status, title: p.title, subtitle: p.subtitle, client: p.client, intro: p.intro,
  sections: p.sections, timeline: p.timeline, pricing: p.pricing, validUntil: p.validUntil, agreement: p.agreement, caseStudies: p.caseStudies || [],
  createdAt: p.createdAt, sentAt: p.sentAt, acceptedAt: p.acceptedAt, acceptedBy: p.acceptedBy,
  sender: { name: p.sender.name }, comments: p.comments, settings: settings(p),
});


// ---------- client ----------
async function view(req, context, q) {
  const p = await load(q.get('p'), q.get('t'));
  if (!p) return fail('This proposal link is invalid or has been removed.', 404);
  const admin = isAdmin(req);
  if (p.status !== 'draft' && !admin && !q.get('preview')) {
    const w = who(req, context), fromEmail = q.get('src') === 'email';
    // Every visit counts, but a refresh within 10 minutes on the same device doesn't.
    const last = [...p.events].reverse().find((e) => e.kind === 'viewed' && e.ua === w.ua);
    if (fromEmail || !last || Date.now() - Date.parse(last.at) > 600_000) {
      p.events.push({ at: new Date().toISOString(), kind: 'viewed', label: fromEmail ? 'Opened from email' : 'Viewed', detail: device(w.ua), ...w });
      await save(p);
    }
  }
  return json({ ...publicView(p), activity: await activity(p, admin) });
}

/** Short device description from a user agent, e.g. "iPhone · Safari". */
function device(ua = '') {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [os, br].filter(Boolean).join(' · ');
}

const KIND = { Created: 'created', Edited: 'edited' };
/** The running log. Andrew sees everything; the client sees sends, edits, comments and milestones. */
async function activity(p, admin) {
  const items = p.events.map((e) => {
    const kind = e.kind || KIND[e.label] || (e.label.startsWith('Emailed') ? 'sent' : e.label.startsWith('Accepted') ? 'accepted' : e.label === 'Viewed' ? 'viewed' : 'other');
    return { at: e.at, kind, label: kind === 'sent' && !admin ? `${p.sender.name} sent the proposal` : e.label, detail: kind === 'sent' && !admin ? undefined : e.detail };
  });
  for (const c of p.comments) items.push({ at: c.at, kind: 'comment', label: `${c.name} ${c.parent ? 'replied on' : 'commented on'} ${sectionName(p, c.section)}` });
  if (p.signDocId) {
    const d = await esignStore().get(`${p.signDocId}/meta.json`, { type: 'json' }).catch(() => null);
    if (d?.emailedAt) items.push({ at: d.emailedAt, kind: 'agreement', label: 'Agreement sent for signature', detail: 'MSA and Statement of Work' });
    if (d?.completedAt) items.push({ at: d.completedAt, kind: 'signed', label: `Agreement signed by ${d.signedName || d.signer.name}` });
  }
  const show = admin ? items : items.filter((i) => ['sent', 'edited', 'comment', 'accepted', 'agreement', 'signed'].includes(i.kind));
  return show.sort((a, b) => b.at.localeCompare(a.at));
}

async function comment(req, context) {
  const b = await req.json().catch(() => ({}));
  const admin = isAdmin(req);
  const p = admin ? await load(b.p) : await load(b.p, b.t);
  if (!p) return fail('Not found.', 404);
  if (!admin && !settings(p).comments) return fail('Comments are turned off for this proposal.', 403);
  const text = str(b.text, 2000);
  if (!text) return fail('Write a comment first.');
  const section = b.section === 'general' || p.sections.some((s) => s.id === b.section) || ['timeline', 'pricing', 'intro', 'work'].includes(b.section)
    ? b.section : 'general';
  // A reply joins the thread of an existing comment in the same section (threads are one level deep).
  const root = b.parent && p.comments.find((x) => x.id === b.parent && x.section === section);
  const parent = root ? (root.parent || root.id) : undefined;
  const c = { id: newId(), section, text, at: new Date().toISOString(), author: admin ? 'sender' : 'client', name: admin ? p.sender.name : p.client.name, ...(parent ? { parent } : {}) };
  p.comments.push(c);
  await save(p);
  const origin = appOrigin(req);
  const where = section === 'general' ? '' : ` on "${esc(sectionName(p, section))}"`;
  try {
    if (admin) {
      await sendEmail({
        to: `${p.client.name} <${p.client.email}>`, replyTo: p.sender.email,
        subject: `${p.sender.name} replied on "${p.title}"`,
        html: emailShell(`<p><strong>${esc(p.sender.name)}</strong> replied${where}:</p>
          <p style="border-left:3px solid #e3e8eb;padding-left:12px">${esc(text).replace(/\n/g, '<br>')}</p>${button(link(origin, p) + '&src=email', 'View the proposal')}`, origin),
      });
    } else {
      await sendEmail({
        to: `${p.sender.name} <${p.sender.email}>`, replyTo: p.client.email,
        subject: `${p.client.name} commented on "${p.title}"`,
        html: emailShell(`<p><strong>${esc(p.client.name)}</strong> commented${where}:</p>
          <p style="border-left:3px solid #e3e8eb;padding-left:12px">${esc(text).replace(/\n/g, '<br>')}</p>${button(link(origin, p) + '&admin=1', 'Reply on the proposal')}`, origin),
      });
    }
  } catch (e) { console.error('proposal comment email failed', e); }
  return json({ ok: true, comment: c });
}
const sectionName = (p, id) =>
  ({ intro: 'Overview', timeline: 'Timeline', pricing: 'Investment', work: 'Selected work' })[id] || p.sections.find((s) => s.id === id)?.heading || 'the proposal';

async function accept(req, context) {
  const b = await req.json().catch(() => ({}));
  const p = await load(b.p, b.t);
  if (!p) return fail('Not found.', 404);
  if (p.status === 'accepted') return fail('This proposal has already been accepted.', 409);
  if (p.status === 'draft') return fail("This proposal hasn't been sent yet.", 409);
  if (!settings(p).accept) return fail(`${p.sender.name} hasn't turned on accepting for this proposal.`, 403);
  if (p.validUntil && new Date(`${p.validUntil}T23:59:59Z`) < new Date()) return fail('This proposal has expired. Please contact Andrew for an updated one.', 409);
  const name = str(b.name, 120);
  if (!name || b.agree !== true) return fail('Type your name and confirm to accept.');

  const now = new Date().toISOString();
  // With signature off, accepting is the agreement step: no MSA + SOW is created for e-signing.
  const sign = settings(p).signature;
  const { bytes, fields } = sign ? await buildSow({ proposal: p, acceptedAt: now }) : {};
  const doc = sign && await createSignDoc({
    store: esignStore(), pdfBytes: bytes,
    title: `${p.title} - MSA + SOW`.slice(0, 200),
    signer: { name: p.client.name, email: p.client.email }, sender: p.sender,
    message: `This agreement comes from the proposal you accepted on ${fmtDate(now)}.`,
    fields, event: { label: `Created from the proposal "${p.title}", accepted by ${name} <${p.client.email}>`, ...who(req, context) },
  });
  p.status = 'accepted';
  p.acceptedAt = now;
  p.acceptedBy = name;
  if (doc) p.signDocId = doc.id;
  p.events.push({ at: now, kind: 'accepted', label: `Accepted by ${name}`, ...who(req, context) });
  await save(p);

  const origin = appOrigin(req);
  try {
    await sendEmail({
      to: `${p.sender.name} <${p.sender.email}>`, replyTo: p.client.email,
      subject: `${name} accepted "${p.title}"`,
      html: emailShell(`<p><strong>${esc(name)}</strong> (${esc(p.client.company || p.client.email)}) accepted <strong>${esc(p.title)}</strong>.</p>
        ${doc ? `<p>The MSA and SOW are ready. Add your signature and send it to ${esc(p.client.name.split(' ')[0])} to sign.</p>
        ${button(`${origin}/sign/admin/#doc/${doc.id}`, 'Review and countersign')}` : button(`${origin}/sign/admin/#proposal/${p.id}`, 'View the proposal')}`, origin),
    });
  } catch (e) { console.error('proposal accept email failed', e); }
  return json({ ok: true, acceptedAt: now });
}

// ---------- admin ----------
async function upsert(req, context) {
  const b = await req.json().catch(() => null);
  if (!b) return fail('Send the proposal as JSON.');
  let data;
  try { data = clean(b.proposal || b); } catch (e) { return fail(e.message); }
  const now = new Date().toISOString();
  let p = b.id ? await load(b.id) : null;
  if (b.id && !p) return fail('Not found.', 404);
  if (p?.status === 'accepted') return fail('This proposal was accepted, so it can no longer change.', 409);
  if (p) {
    const changes = diff(p, data);
    if (!changes.length) return json({ id: p.id, url: link(appOrigin(req), p), status: p.status, changes });
    Object.assign(p, data, { updatedAt: now });
    p.events.push({ at: now, kind: 'edited', label: `${p.sender.name} updated the proposal`, detail: changes.join('. ') });
  }
  else p = { id: newId(), token: newToken(), status: 'draft', ...data, sender: sender(), comments: [], createdAt: now, events: [{ at: now, kind: 'created', label: 'Proposal created', ...who(req, context) }] };
  await save(p);
  return json({ id: p.id, url: link(appOrigin(req), p), status: p.status });
}

async function send(req) {
  const b = await req.json().catch(() => ({}));
  const p = await load(b.id);
  if (!p) return fail('Not found.', 404);
  if (p.status === 'accepted') return fail('Already accepted.', 409);
  // Recipients: the client by default, plus anyone Andrew adds.
  const to = [...new Set((Array.isArray(b.to) && b.to.length ? b.to : [p.client.email]).map((e) => str(e, 200).toLowerCase()))];
  if (!to.length) return fail('Add at least one email address.');
  if (to.length > 10) return fail('Send to 10 people or fewer at a time.');
  const bad = to.find((e) => !EMAIL.test(e));
  if (bad) return fail(`"${bad}" isn't a valid email address.`);
  if (b.settings) {
    const s = b.settings;
    p.settings = { accept: s.accept !== false, comments: s.comments !== false, signature: s.accept !== false && s.signature !== false };
  }
  const opt = settings(p);
  const origin = appOrigin(req);
  const total = p.pricing.items.reduce((n, i) => n + i.amount, 0);
  const can = [opt.comments && 'comment on any section', opt.accept && "accept it when you're ready"].filter(Boolean);
  for (const email of to) {
    const isClient = email === p.client.email.toLowerCase();
    await sendEmail({
      to: isClient ? `${p.client.name} <${p.client.email}>` : email, replyTo: p.sender.email,
      subject: `Proposal: ${p.title}`,
      html: emailShell(`<p>Hi ${isClient ? esc(p.client.name.split(' ')[0]) : 'there'},</p>
        <p>${esc(p.sender.name)} sent ${isClient ? 'you' : `${esc(p.client.company || p.client.name)}`} a proposal: <strong>${esc(p.title)}</strong>${total ? ` (${esc(money(total, p.pricing.currency))})` : ''}.</p>
        ${b.message ? `<p style="border-left:3px solid #e3e8eb;padding-left:12px;color:#626669">${esc(str(b.message, 2000)).replace(/\n/g, '<br>')}</p>` : ''}
        ${can.length ? `<p>You can ${can.join(', and ')}.</p>` : ''}
        ${button(link(origin, p) + '&src=email', 'View the proposal')}
        <p style="color:#626669;font-size:13px">This link is private. Please don't forward it.</p>`, origin),
    });
  }
  const now = new Date().toISOString();
  const resend = !!p.sentAt;
  p.status = 'sent';
  p.sentAt = now;
  p.recipients = to;
  const off = [!opt.accept && 'accepting', !opt.comments && 'comments'].filter(Boolean);
  p.events.push({ at: now, kind: 'sent', label: `${resend ? 'Resent' : 'Sent'} to ${to.join(', ')}`,
    detail: off.length ? `${off.join(' and ')} turned off`.replace(/^./, (c) => c.toUpperCase()) : (opt.accept && !opt.signature ? 'Accepting without an e-signed agreement' : undefined) });
  await save(p);
  return json({ ok: true, to });
}

async function list(req) {
  const st = store();
  const { blobs } = await st.list();
  const all = (await Promise.all(blobs.filter((b) => /^[a-f0-9]{18}\.json$/.test(b.key)).map((b) => st.get(b.key, { type: 'json' })))).filter(Boolean);
  const origin = appOrigin(req);
  // The latest few events per proposal feed the dashboard's activity column.
  return json(await Promise.all(all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(async (p) => ({
    id: p.id, title: p.title, client: p.client, status: p.status, source: p.source || '', createdAt: p.createdAt, sentAt: p.sentAt,
    acceptedAt: p.acceptedAt, comments: p.comments.length, signDocId: p.signDocId, url: link(origin, p),
    activity: (await activity(p, true)).slice(0, 12).map(({ at, kind, label }) => ({ at, kind, label })),
  }))));
}

// ---------- images for case studies ----------
const IMG_TYPES = { 'image/webp': 1, 'image/png': 1, 'image/jpeg': 1, 'image/gif': 1, 'image/avif': 1 };
async function uploadImage(req) {
  const type = (req.headers.get('content-type') || '').split(';')[0].trim();
  if (!IMG_TYPES[type]) return fail('Upload a WebP, PNG, JPEG, GIF or AVIF image.');
  const buf = await req.arrayBuffer();
  if (!buf.byteLength) return fail('That image is empty.');
  if (buf.byteLength > 4.5 * 1024 * 1024) return fail('Images must be under 4.5 MB.');
  const k = newId();
  await store().set(`img/${k}`, buf, { metadata: { type } });
  return json({ url: `/api/proposals/image?k=${k}` });
}
async function image(q) {
  const k = q.get('k') || '';
  if (!/^[a-f0-9]{18}$/.test(k)) return fail('Not found.', 404);
  const r = await store().getWithMetadata(`img/${k}`, { type: 'arrayBuffer' });
  if (!r) return fail('Not found.', 404);
  return new Response(r.data, { headers: { 'Content-Type': r.metadata?.type || 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' } });
}

/** Everything about one proposal, for the dashboard's detail and edit screens. */
async function getOne(req, q) {
  const p = await load(q.get('id'));
  if (!p) return fail('Not found.', 404);
  let signDoc = null;
  if (p.signDocId) {
    const d = await esignStore().get(`${p.signDocId}/meta.json`, { type: 'json' }).catch(() => null);
    if (d) signDoc = { id: d.id, token: d.token, title: d.title, status: d.status, emailedAt: d.emailedAt, completedAt: d.completedAt, signer: d.signer };
  }
  return json({ ...publicView(p), source: p.source || '', inquiry: p.inquiry, templateId: p.templateId || '', url: link(appOrigin(req), p), activity: await activity(p, true), signDoc, recipients: p.recipients || [p.client.email] });
}

async function remove(req) {
  const b = await req.json().catch(() => ({}));
  if (!validId(b.id)) return fail('Not found.', 404);
  await store().delete(`${b.id}.json`);
  return json({ ok: true });
}

// ---------- inquiries from the site's contact form ----------
// A visitor picks a package and sends the form. That creates a draft proposal for them here
// (client details, the package's timeline and price filled in) and emails Andrew a link to it.
const isoDay = (d) => d.toISOString().slice(0, 10);
const shortDay = (d) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
async function inquiry(req, context) {
  const b = await req.json().catch(() => null);
  if (!b) return fail('Send the inquiry as JSON.');
  if (str(b['company-url'], 200)) return json({ ok: true }); // honeypot: pretend it worked
  const name = str(b.name, 120), email = str(b.email, 200).toLowerCase(), company = str(b.company, 160), message = str(b.message, 4000);
  const pkg = packageById(str(b.package, 40));
  if (!name) return fail('Add your name.');
  if (!isEmail(email)) return fail('Add a valid email address.');
  if (!pkg) return fail('Pick a package.');

  // At most 5 inquiries an hour from one address.
  const w = who(req, context);
  const rateKey = `inquiry-rate/${(w.ip || 'unknown').replace(/[^\w.:-]/g, '')}`;
  const hits = ((await store().get(rateKey, { type: 'json' }).catch(() => null)) || []).filter((t) => Date.now() - t < 3600_000);
  if (hits.length >= 5) return fail('Too many inquiries from this connection. Please email hello@andrewdaniels.design instead.', 429);
  await store().setJSON(rateKey, [...hits, Date.now()]);

  // The start date the visitor saw, if it's sensible; otherwise work it out here.
  const now = new Date();
  let start = /^\d{4}-\d{2}-\d{2}$/.test(b.start || '') ? new Date(b.start + 'T00:00:00Z') : null;
  if (!start || start - now < 0 || start - now > 8 * 864e5) start = startDate(now);
  const phases = schedule(pkg, start);
  const scope = SCOPES.find((s) => s.id === pkg.scope);
  const price = priceLabel(pkg);
  const valid = new Date(now); valid.setUTCDate(valid.getUTCDate() + 30);

  let data;
  try {
    data = clean({
      title: `${pkg.name} for ${company || name}`,
      subtitle: pkg.blurb,
      client: { name, email, company },
      intro: message ? `From your inquiry:\n\n${message}` : '',
      sections: [{ heading: "What's included", body: pkg.includes.map((i) => `- ${i}`).join('\n') }],
      timeline: phases.map((ph) => ({
        phase: ph.name,
        duration: ph.from === ph.to ? `Day ${ph.from}` : `Days ${ph.from}–${ph.to}`,
        detail: `${ph.detail} (${shortDay(ph.start)}${ph.from === ph.to ? '' : ` – ${shortDay(ph.end)}`})`,
      })),
      pricing: {
        currency: 'USD',
        items: [{ item: `${pkg.name} · ${scope.label}, ${pkg.length}`, detail: `Estimate from the ${price} package. Set the final price after the intro call.`, amount: pkg.price }],
        terms: '50% to start, 50% on delivery.',
      },
      validUntil: isoDay(valid),
    });
  } catch (e) { return fail(e.message); }

  const at = now.toISOString();
  const p = {
    id: newId(), token: newToken(), status: 'draft', ...data, sender: sender(), comments: [], createdAt: at,
    source: 'inquiry',
    inquiry: { scope: pkg.scope, package: pkg.id, price, start: isoDay(start), message, submittedAt: at },
    events: [{ at, kind: 'created', label: 'Created from a website inquiry', detail: `${pkg.name} (${scope.label}, ${pkg.length}), ${price}`, ...w }],
  };
  await save(p);

  const origin = appOrigin(req);
  try {
    await sendEmail({
      to: `${p.sender.name} <${p.sender.email}>`, replyTo: `${name} <${email}>`,
      subject: `New inquiry: ${company || name} · ${pkg.name}, ${price}`,
      html: emailShell(`<p><strong>${esc(name)}</strong>${company ? ` (${esc(company)})` : ''} sent an inquiry from your site.</p>
        <p><strong>${esc(pkg.name)}</strong> · ${esc(scope.label)}, ${esc(pkg.length)} · ${esc(price)}<br>
        Earliest start: ${esc(shortDay(start))}<br>Email: <a href="mailto:${esc(email)}">${esc(email)}</a></p>
        ${message ? `<p style="white-space:pre-wrap;padding:12px 14px;background:#f1f3f5;border-radius:8px">${esc(message)}</p>` : ''}
        <p>A draft proposal with their details, the package's timeline and its price is waiting in your dashboard. They were told you'll reply within 24 hours.</p>
        ${button(`${origin}/sign/admin/#proposal/${p.id}`, 'Open the draft proposal')}`, origin),
    });
  } catch (e) { console.error('Inquiry email failed:', e); }

  // A receipt to the person who asked: what they sent and when they'll hear back.
  try {
    const end = phases.length ? phases[phases.length - 1].end : null;
    const m = inquiryEmail({ name, company, message, packageName: pkg.name, scopeLabel: scope.label, price, length: pkg.length, start: isoDay(start), end: end ? isoDay(end) : '' });
    await sendEmail({
      to: `${name} <${email}>`, from: env('PORTAL_FROM_EMAIL', 'Andrew Daniels <hello@mail.andrewdaniels.design>'), replyTo: env('PORTAL_REPLY_TO', 'Andrew Daniels <hello@andrewdaniels.design>'),
      subject: m.subject, html: m.html, text: m.text,
    });
  } catch (e) { console.error('Inquiry receipt failed:', e); }
  return json({ ok: true, start: isoDay(start) });
}

/** Owner preview of the MSA + SOW this proposal would produce if accepted today. */
async function previewAgreement(q) {
  const p = await store().get(`${q.get('id')}.json`, { type: 'json' });
  if (!p) return fail('Not found.', 404);
  const { bytes } = await buildSow({ proposal: p, acceptedAt: p.acceptedAt || new Date().toISOString() });
  return new Response(bytes, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="agreement-preview.pdf"', 'Cache-Control': 'no-store' } });
}

export default async (req, context) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/proposals\/?/, '');
  const q = url.searchParams;
  try {
    if (req.method === 'GET' && route === 'view') return await view(req, context, q);
    if (req.method === 'GET' && route === 'image') return await image(q);
    if (req.method === 'POST' && route === 'comment') return await comment(req, context);
    if (req.method === 'POST' && route === 'accept') return await accept(req, context);
    if (req.method === 'POST' && route === 'inquiry') return await inquiry(req, context);

    if (env('ESIGN_ADMIN_PASSWORD').length < 12) return fail('ESIGN_ADMIN_PASSWORD is missing or too short on this deploy.', 503);
    if (!isAdmin(req)) return fail('Wrong password.', 401);
    if (req.method === 'GET' && route === 'list') return await list(req);
    if (req.method === 'GET' && route === 'get') return await getOne(req, q);
    if (req.method === 'POST' && route === 'save') return await upsert(req, context);
    if (req.method === 'POST' && route === 'send') return await send(req);
    if (req.method === 'POST' && route === 'delete') return await remove(req);
    if (req.method === 'POST' && route === 'upload') return await uploadImage(req);
    if (req.method === 'GET' && route === 'templates') return await getTemplates();
    if (req.method === 'POST' && route === 'templates') return await saveTemplates(req);
    if (req.method === 'GET' && route === 'agreement') return await previewAgreement(url.searchParams);
    return fail('Not found.', 404);
  } catch (e) {
    console.error(e);
    return fail(e.message || 'Something went wrong.', 500);
  }
};
