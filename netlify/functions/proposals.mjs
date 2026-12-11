// Proposals: Andrew writes one (from chat, via the admin API), the client reads it on a private
// link, comments on sections and accepts it. Accepting turns it into an SOW, attached to the MSA,
// as a signing document that waits for Andrew's countersignature in /sign/admin/.
//
// Uses the same env vars as esign.mjs (ESIGN_ADMIN_PASSWORD, ESIGN_SENDER_EMAIL, RESEND_API_KEY, ...).
import { getStore } from '@netlify/blobs';
import { env, newId, newToken, safeEqual, esc, sendEmail, emailShell, button, createSignDoc, fmtDate } from '../lib/esign.mjs';
import { buildSow, money } from '../lib/sow.mjs';

export const config = { path: '/api/proposals/*' };

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
const fail = (msg, status = 400) => json({ error: msg }, status);
const store = () => getStore({ name: 'proposals', consistency: 'strong' });
const esignStore = () => getStore({ name: 'esign', consistency: 'strong' });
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
function clean(d) {
  const client = { name: str(d.client?.name, 120), email: str(d.client?.email, 200).toLowerCase(), company: str(d.client?.company, 160) };
  const p = {
    title: str(d.title, 160),
    subtitle: str(d.subtitle, 300),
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
  };
  if (!p.title) throw new Error('Add a title.');
  if (!client.name) throw new Error("Add the client's name.");
  if (!isEmail(client.email)) throw new Error("Add the client's email.");
  return p;
}
const publicView = (p) => ({
  id: p.id, status: p.status, title: p.title, subtitle: p.subtitle, client: p.client, intro: p.intro,
  sections: p.sections, timeline: p.timeline, pricing: p.pricing, validUntil: p.validUntil,
  createdAt: p.createdAt, sentAt: p.sentAt, acceptedAt: p.acceptedAt, acceptedBy: p.acceptedBy,
  sender: { name: p.sender.name }, comments: p.comments,
});

// ---------- client ----------
async function view(req, context, q) {
  const p = await load(q.get('p'), q.get('t'));
  if (!p) return fail('This proposal link is invalid or has been removed.', 404);
  if (p.status === 'sent' && !q.get('preview')) {
    const last = [...p.events].reverse().find((e) => e.label === 'Viewed');
    if (!last || Date.now() - Date.parse(last.at) > 3600_000) {
      p.events.push({ at: new Date().toISOString(), label: 'Viewed', ...who(req, context) });
      await save(p);
    }
  }
  return json(publicView(p));
}

async function comment(req, context) {
  const b = await req.json().catch(() => ({}));
  const admin = isAdmin(req);
  const p = admin ? await load(b.p) : await load(b.p, b.t);
  if (!p) return fail('Not found.', 404);
  const text = str(b.text, 2000);
  if (!text) return fail('Write a comment first.');
  const section = b.section === 'general' || p.sections.some((s) => s.id === b.section) || ['timeline', 'pricing', 'intro'].includes(b.section)
    ? b.section : 'general';
  const c = { id: newId(), section, text, at: new Date().toISOString(), author: admin ? 'sender' : 'client', name: admin ? p.sender.name : p.client.name };
  p.comments.push(c);
  await save(p);
  const origin = new URL(req.url).origin;
  const where = section === 'general' ? '' : ` on "${esc(sectionName(p, section))}"`;
  try {
    if (admin) {
      await sendEmail({
        to: `${p.client.name} <${p.client.email}>`, replyTo: p.sender.email,
        subject: `${p.sender.name} replied on "${p.title}"`,
        html: emailShell(`<p><strong>${esc(p.sender.name)}</strong> replied${where}:</p>
          <p style="border-left:3px solid #e3e8eb;padding-left:12px">${esc(text).replace(/\n/g, '<br>')}</p>${button(link(origin, p), 'View the proposal')}`, origin),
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
  ({ intro: 'Overview', timeline: 'Timeline', pricing: 'Investment' })[id] || p.sections.find((s) => s.id === id)?.heading || 'the proposal';

async function accept(req, context) {
  const b = await req.json().catch(() => ({}));
  const p = await load(b.p, b.t);
  if (!p) return fail('Not found.', 404);
  if (p.status === 'accepted') return fail('This proposal has already been accepted.', 409);
  if (p.status === 'draft') return fail("This proposal hasn't been sent yet.", 409);
  if (p.validUntil && new Date(`${p.validUntil}T23:59:59Z`) < new Date()) return fail('This proposal has expired. Please contact Andrew for an updated one.', 409);
  const name = str(b.name, 120);
  if (!name || b.agree !== true) return fail('Type your name and confirm to accept.');

  const now = new Date().toISOString();
  const msa = await store().get('msa-template.pdf', { type: 'arrayBuffer' });
  const { bytes, fields } = await buildSow({ proposal: p, msaBytes: msa ? new Uint8Array(msa) : null, acceptedAt: now });
  const doc = await createSignDoc({
    store: esignStore(), pdfBytes: bytes,
    title: `${p.title} - MSA + SOW`.slice(0, 200),
    signer: { name: p.client.name, email: p.client.email }, sender: p.sender,
    message: `This agreement comes from the proposal you accepted on ${fmtDate(now)}.`,
    fields, event: { label: `Created from proposal ${p.id}, accepted by ${name} <${p.client.email}>`, ...who(req, context) },
  });
  p.status = 'accepted';
  p.acceptedAt = now;
  p.acceptedBy = name;
  p.signDocId = doc.id;
  p.events.push({ at: now, label: `Accepted by ${name}`, ...who(req, context) });
  await save(p);

  const origin = new URL(req.url).origin;
  try {
    await sendEmail({
      to: `${p.sender.name} <${p.sender.email}>`, replyTo: p.client.email,
      subject: `${name} accepted "${p.title}"`,
      html: emailShell(`<p><strong>${esc(name)}</strong> (${esc(p.client.company || p.client.email)}) accepted <strong>${esc(p.title)}</strong>.</p>
        <p>The MSA and SOW are ready. Add your signature and send it to ${esc(p.client.name.split(' ')[0])} to sign.</p>
        ${button(`${origin}/sign/admin/`, 'Review and countersign')}`, origin),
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
  if (p) { Object.assign(p, data, { updatedAt: now }); p.events.push({ at: now, label: 'Edited' }); }
  else p = { id: newId(), token: newToken(), status: 'draft', ...data, sender: sender(), comments: [], createdAt: now, events: [{ at: now, label: 'Created', ...who(req, context) }] };
  await save(p);
  return json({ id: p.id, url: link(new URL(req.url).origin, p), status: p.status });
}

async function send(req) {
  const b = await req.json().catch(() => ({}));
  const p = await load(b.id);
  if (!p) return fail('Not found.', 404);
  if (p.status === 'accepted') return fail('Already accepted.', 409);
  const origin = new URL(req.url).origin;
  const total = p.pricing.items.reduce((n, i) => n + i.amount, 0);
  await sendEmail({
    to: `${p.client.name} <${p.client.email}>`, replyTo: p.sender.email,
    subject: `Proposal: ${p.title}`,
    html: emailShell(`<p>Hi ${esc(p.client.name.split(' ')[0])},</p>
      <p>${esc(p.sender.name)} sent you a proposal: <strong>${esc(p.title)}</strong>${total ? ` (${esc(money(total, p.pricing.currency))})` : ''}.</p>
      ${b.message ? `<p style="border-left:3px solid #e3e8eb;padding-left:12px;color:#626669">${esc(str(b.message, 2000)).replace(/\n/g, '<br>')}</p>` : ''}
      <p>You can comment on any section, and accept it when you're ready.</p>
      ${button(link(origin, p), 'View the proposal')}
      <p style="color:#626669;font-size:13px">This link is private to you. Please don't forward it.</p>`, origin),
  });
  const now = new Date().toISOString();
  p.status = 'sent';
  p.sentAt = now;
  p.events.push({ at: now, label: `Emailed to ${p.client.email}` });
  await save(p);
  return json({ ok: true });
}

async function list(req) {
  const st = store();
  const { blobs } = await st.list();
  const all = await Promise.all(blobs.filter((b) => /^[a-f0-9]{18}\.json$/.test(b.key)).map((b) => st.get(b.key, { type: 'json' })));
  const origin = new URL(req.url).origin;
  return json(all.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((p) => ({
    id: p.id, title: p.title, client: p.client, status: p.status, createdAt: p.createdAt, sentAt: p.sentAt,
    acceptedAt: p.acceptedAt, comments: p.comments.length, signDocId: p.signDocId, url: link(origin, p),
  })));
}

async function remove(req) {
  const b = await req.json().catch(() => ({}));
  if (!validId(b.id)) return fail('Not found.', 404);
  await store().delete(`${b.id}.json`);
  return json({ ok: true });
}

async function uploadMsa(req) {
  const form = await req.formData();
  const file = form.get('pdf');
  if (!file || typeof file === 'string') return fail('Attach the MSA as a PDF.');
  if (file.size > 5 * 1024 * 1024) return fail('PDF must be under 5 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') return fail("That file isn't a PDF.");
  await store().set('msa-template.pdf', bytes);
  return json({ ok: true });
}

export default async (req, context) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/proposals\/?/, '');
  const q = url.searchParams;
  try {
    if (req.method === 'GET' && route === 'view') return await view(req, context, q);
    if (req.method === 'POST' && route === 'comment') return await comment(req, context);
    if (req.method === 'POST' && route === 'accept') return await accept(req, context);

    if (env('ESIGN_ADMIN_PASSWORD').length < 12) return fail('ESIGN_ADMIN_PASSWORD is missing or too short on this deploy.', 503);
    if (!isAdmin(req)) return fail('Wrong password.', 401);
    if (req.method === 'GET' && route === 'list') return await list(req);
    if (req.method === 'POST' && route === 'save') return await upsert(req, context);
    if (req.method === 'POST' && route === 'send') return await send(req);
    if (req.method === 'POST' && route === 'delete') return await remove(req);
    if (req.method === 'POST' && route === 'msa') return await uploadMsa(req);
    return fail('Not found.', 404);
  } catch (e) {
    console.error(e);
    return fail(e.message || 'Something went wrong.', 500);
  }
};
