// E-signature API. Pages live in public/sign/ (signer) and public/sign/admin/ (Andrew only).
//
// Env vars (Netlify → Project configuration → Environment variables):
//   ESIGN_ADMIN_PASSWORD  required (12+ chars). Only someone with this can upload, send and list documents.
//   ESIGN_SENDER_EMAIL    required. Your address: gets the completion email and replies.
//   RESEND_API_KEY        required to send email.
//   ESIGN_FROM_EMAIL      optional. Default "Andrew Daniels Design <sign@mail.uncomn.co>" (must be a verified Resend domain).
//   ESIGN_SENDER_NAME     optional. Default "Andrew Daniels".
import { getStore } from '@netlify/blobs';
import {
  env, sha256, newId, newToken, safeEqual, esc, FIELD_TYPES, CONSENT_TEXT, dataUrlToBytes, fmtDate,
  stampFields, appendCertificate, winAnsi, PDFDocument, sendEmail, emailShell, button,
} from '../lib/esign.mjs';
import { appOrigin } from '../lib/origin.mjs';

export const config = { path: '/api/esign/*' };

const MAX_PDF = 5 * 1024 * 1024;
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
const fail = (msg, status = 400) => json({ error: msg }, status);

// Strong reads need Netlify's edge; the local `netlify dev` blob store doesn't support them.
const consistency = () => (process.env.NETLIFY_DEV === 'true' ? {} : { consistency: 'strong' });
const store = () => getStore({ name: 'esign', ...consistency() });
const sender = () => {
  const email = env('ESIGN_SENDER_EMAIL');
  if (!email) throw new Error('ESIGN_SENDER_EMAIL is not set.');
  return { name: env('ESIGN_SENDER_NAME', 'Andrew Daniels'), email };
};

function isAdmin(req) {
  const pw = env('ESIGN_ADMIN_PASSWORD');
  if (!pw || pw.length < 12) return false; // refuse to run with no / weak password
  const auth = req.headers.get('authorization') || '';
  return safeEqual(auth.replace(/^Bearer /, ''), pw);
}

const who = (req, context) => ({
  ip: context?.ip || req.headers.get('x-nf-client-connection-ip') || '',
  ua: (req.headers.get('user-agent') || '').slice(0, 200),
});

const validId = (id) => /^[a-f0-9]{18}$/.test(id || '');
async function loadDoc(id, token) {
  if (!validId(id)) return null;
  const meta = await store().get(`${id}/meta.json`, { type: 'json' });
  if (!meta || !safeEqual(token, meta.token)) return null;
  return meta;
}
const saveMeta = (meta) => store().setJSON(`${meta.id}/meta.json`, meta);
const signUrl = (origin, meta) => `${origin}/sign/?d=${meta.id}&t=${meta.token}`;
const fileName = (meta, suffix) =>
  `${meta.title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'document'}${suffix}.pdf`;

async function emailSigner(origin, meta) {
  const s = meta.sender;
  await sendEmail({
    to: `${meta.signer.name} <${meta.signer.email}>`,
    replyTo: s.email,
    subject: `${s.name} sent you "${meta.title}" to sign`,
    html: emailShell(`
      <p>Hi ${esc(meta.signer.name.split(' ')[0])},</p>
      <p>${esc(s.name)} sent you <strong>${esc(meta.title)}</strong> to review and sign.</p>
      ${meta.message ? `<p style="border-left:3px solid #e3e8eb;padding-left:12px;color:#626669">${esc(meta.message).replace(/\n/g, '<br>')}</p>` : ''}
      ${button(signUrl(origin, meta), 'Review and sign')}
      <p style="color:#626669;font-size:13px">This link is private to you. Please don't forward it.</p>`, origin),
  });
}

// ---------- admin ----------

async function create(req, context) {
  const form = await req.formData();
  const file = form.get('pdf');
  let data;
  try { data = JSON.parse(form.get('data') || '{}'); } catch { return fail('Bad data.'); }
  if (!file || typeof file === 'string') return fail('Attach a PDF.');
  if (file.size > MAX_PDF) return fail('PDF must be under 5 MB.');
  const original = new Uint8Array(await file.arrayBuffer());

  const title = winAnsi(data.title).trim();
  const signer = { name: winAnsi(data.signer?.name).trim(), email: String(data.signer?.email || '').trim().toLowerCase() };
  if (!title) return fail('Add a document title.');
  if (!signer.name) return fail("Add the signer's name.");
  if (!/^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$/.test(signer.email)) return fail("Add the signer's email.");

  let pdf;
  try { pdf = await PDFDocument.load(original); } catch { return fail("That file couldn't be read as a PDF."); }
  const pageCount = pdf.getPageCount();
  const num = (n) => Math.min(1, Math.max(0, Number(n) || 0));
  const fields = (Array.isArray(data.fields) ? data.fields : []).slice(0, 60).map((f) => ({
    page: Math.min(pageCount - 1, Math.max(0, parseInt(f.page, 10) || 0)),
    x: num(f.x), y: num(f.y), w: Math.max(0.01, num(f.w)), h: Math.max(0.01, num(f.h)),
    type: FIELD_TYPES.includes(f.type) ? f.type : 'text',
    role: f.role === 'sender' ? 'sender' : 'signer',
    label: winAnsi(f.label || '').slice(0, 40),
    value: f.role === 'sender' && f.type === 'text' ? winAnsi(f.value) : undefined,
  }));
  if (!fields.some((f) => f.role === 'signer' && f.type === 'signature'))
    return fail('Place at least one signature field for the signer.');

  const s = sender();
  const now = new Date().toISOString();
  // Stamp Andrew's own fields now, so the signer sees (and agrees to) the countersigned document.
  // With no signature yet (e.g. a document prepared for him), it waits as a draft until he adds it.
  const needsSig = fields.some((f) => f.role === 'sender' && f.type === 'signature');
  let sigPng = null;
  if (needsSig && data.senderSignature) {
    try { sigPng = dataUrlToBytes(data.senderSignature); } catch { return fail('Draw your signature first.'); }
  }
  const draft = needsSig && !sigPng;
  if (!draft) await stampSender(pdf, fields, sigPng, s, now);
  const sent = await pdf.save();

  const { ip, ua } = who(req, context);
  const meta = {
    id: newId(), token: newToken(), title, signer, sender: s,
    message: String(data.message || '').slice(0, 2000),
    fields, status: draft ? 'draft' : 'sent', createdAt: now,
    originalHash: sha256(original), sentHash: sha256(sent),
    events: [{ at: now, label: `Prepared by ${s.name} <${s.email}>`, ip, ua }],
  };
  const st = store();
  await st.set(`${meta.id}/original.pdf`, original);
  await st.set(`${meta.id}/sent.pdf`, sent);
  if (sigPng) { await st.set(`${meta.id}/sender-sig.png`, sigPng); meta.senderSignedAt = now; meta.senderSigVec = cleanSigVec(data.senderSignatureVec); }
  await saveMeta(meta);

  const origin = appOrigin(req);
  if (data.emailSigner && !draft) {
    await emailSigner(origin, meta);
    meta.emailedAt = new Date().toISOString();
    meta.events.push({ at: meta.emailedAt, label: `Signing link emailed to ${signer.email}` });
    await saveMeta(meta);
  }
  return json({ id: meta.id, url: signUrl(origin, meta), emailed: !!data.emailSigner && !draft, draft });
}

/** How a signature was made (drawn strokes or a typed style), for the confirmation page's replay. Anything odd is dropped. */
const SIG_STYLE_IDS = ['vibes', 'delafield', 'allura', 'dancing'];
function cleanSigVec(v) {
  if (!v || typeof v !== 'object') return null;
  if (v.kind === 'type') {
    const text = String(v.text || '').slice(0, 80).trim();
    return text && SIG_STYLE_IDS.includes(v.style) ? { kind: 'type', text, style: v.style } : null;
  }
  if (v.kind !== 'draw' || !Array.isArray(v.strokes) || v.strokes.length > 200) return null;
  const num = (n, max) => Number.isFinite(n) && n >= 0 && n <= max;
  const w = Number(v.w), h = Number(v.h);
  if (!num(w, 2000) || !num(h, 1000) || !w || !h) return null;
  let count = 0;
  const strokes = [];
  for (const st of v.strokes) {
    if (!Array.isArray(st) || st.length < 2) continue;
    const pts = [];
    for (const p of st) {
      if (!Array.isArray(p) || !num(p[0], w) || !num(p[1], h) || !num(p[2], 600000)) return null;
      pts.push([Math.round(p[0]), Math.round(p[1]), Math.round(p[2])]);
    }
    count += pts.length;
    if (count > 4000) return null;
    strokes.push(pts);
  }
  return strokes.length ? { kind: 'draw', w, h, lw: 7, strokes } : null;
}

async function stampSender(pdf, fields, sigPng, s, now) {
  const values = {};
  for (const [i, f] of fields.entries()) {
    if (f.role !== 'sender') continue;
    if (f.type === 'signature') values[i] = { signaturePng: sigPng };
    else if (f.type === 'name') values[i] = { text: s.name };
    else if (f.type === 'date') values[i] = { text: fmtDate(now) };
    else values[i] = { text: f.value || '' };
  }
  await stampFields(pdf, fields, values);
}

/** Andrew adds his signature to a draft, which makes it ready for the signer. */
async function countersign(req, context) {
  const body = await req.json().catch(() => ({}));
  const meta = validId(body.id) && (await store().get(`${body.id}/meta.json`, { type: 'json' }));
  if (!meta) return fail('Not found.', 404);
  if (meta.status !== 'draft') return fail('This document already has your signature.');
  let sigPng;
  try { sigPng = dataUrlToBytes(body.signature); } catch { return fail('Draw your signature first.'); }
  const st = store();
  const original = new Uint8Array(await st.get(`${meta.id}/original.pdf`, { type: 'arrayBuffer' }));
  if (sha256(original) !== meta.originalHash) return fail('Document integrity check failed.', 500);
  const now = new Date().toISOString();
  const pdf = await PDFDocument.load(original);
  await stampSender(pdf, meta.fields, sigPng, meta.sender, now);
  const sent = await pdf.save();
  await st.set(`${meta.id}/sent.pdf`, sent);
  await st.set(`${meta.id}/sender-sig.png`, sigPng);
  meta.senderSigVec = cleanSigVec(body.signatureVec);
  meta.senderSignedAt = now;
  const { ip, ua } = who(req, context);
  meta.sentHash = sha256(sent);
  meta.status = 'sent';
  meta.events.push({ at: now, label: `Signed by ${meta.sender.name} <${meta.sender.email}>`, ip, ua });
  await saveMeta(meta);
  if (body.emailSigner) {
    await emailSigner(appOrigin(req), meta);
    meta.emailedAt = new Date().toISOString();
    meta.events.push({ at: meta.emailedAt, label: `Signing link emailed to ${meta.signer.email}` });
    await saveMeta(meta);
  }
  return json({ ok: true, emailed: !!body.emailSigner });
}

async function list() {
  const st = store();
  const { blobs } = await st.list();
  const metas = await Promise.all(
    blobs.filter((b) => b.key.endsWith('/meta.json')).map((b) => st.get(b.key, { type: 'json' })),
  );
  return json(
    metas.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((m) => ({
      id: m.id, title: m.title, signer: m.signer, status: m.status, createdAt: m.createdAt,
      emailedAt: m.emailedAt, completedAt: m.completedAt, token: m.token, message: m.message,
      events: (m.events || []).map((e) => ({ at: e.at, label: e.label })),
    })),
  );
}

async function sendLink(req) {
  const { id } = await req.json();
  const meta = validId(id) && (await store().get(`${id}/meta.json`, { type: 'json' }));
  if (!meta) return fail('Not found.', 404);
  if (meta.status === 'draft') return fail('Add your signature first.');
  if (meta.status !== 'sent') return fail('Already signed.');
  await emailSigner(appOrigin(req), meta);
  meta.emailedAt = new Date().toISOString();
  meta.events.push({ at: meta.emailedAt, label: `Signing link emailed to ${meta.signer.email}` });
  await saveMeta(meta);
  return json({ ok: true });
}

async function remove(req) {
  const { id } = await req.json();
  if (!validId(id)) return fail('Not found.', 404);
  const st = store();
  await Promise.all(['meta.json', 'original.pdf', 'sent.pdf', 'signed.pdf', 'sender-sig.png', 'signer-sig.png'].map((k) => st.delete(`${id}/${k}`)));
  return json({ ok: true });
}

// ---------- signer ----------

async function getDoc(req, context, q) {
  const meta = await loadDoc(q.get('d'), q.get('t'));
  if (!meta) return fail('This signing link is invalid or has been removed.', 404);
  if (meta.status === 'sent' && !q.get('preview')) {
    const { ip, ua } = who(req, context);
    // Log the first view, then at most one per hour.
    const last = [...meta.events].reverse().find((e) => e.label.startsWith('Viewed'));
    if (!last || Date.now() - Date.parse(last.at) > 3600_000) {
      meta.events.push({ at: new Date().toISOString(), label: `Viewed by ${meta.signer.email}`, ip, ua });
      await saveMeta(meta);
    }
  }
  // Once signed, include both signatures for the confirmation page.
  let signed;
  if (meta.status === 'completed') {
    const st = store();
    const png = async (k) => {
      const b = await st.get(`${meta.id}/${k}`, { type: 'arrayBuffer' });
      return b ? `data:image/png;base64,${Buffer.from(b).toString('base64')}` : null;
    };
    const [senderSig, signerSig] = await Promise.all([png('sender-sig.png'), png('signer-sig.png')]);
    signed = {
      sender: { name: meta.sender.name, at: meta.senderSignedAt || meta.createdAt, signature: senderSig, vector: meta.senderSigVec || null },
      signer: { name: meta.signedName || meta.signer.name, at: meta.completedAt, signature: signerSig, vector: meta.signerSigVec || null },
      id: meta.id,
    };
  }
  return json({
    title: meta.title, status: meta.status, message: meta.message, signed,
    sender: meta.sender, signer: meta.signer, consent: CONSENT_TEXT, completedAt: meta.completedAt,
    fields: meta.fields.map((f, i) => ({ ...f, index: i })).filter((f) => f.role === 'signer'),
  });
}

async function getPdf(q) {
  const meta = await loadDoc(q.get('d'), q.get('t'));
  if (!meta) return fail('Not found.', 404);
  const signed = meta.status === 'completed';
  const bytes = await store().get(`${meta.id}/${signed ? 'signed' : 'sent'}.pdf`, { type: 'arrayBuffer' });
  return new Response(bytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${q.get('download') ? 'attachment' : 'inline'}; filename="${fileName(meta, signed ? '-signed' : '')}"`,
      'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex',
    },
  });
}

async function sign(req, context) {
  const body = await req.json().catch(() => ({}));
  const meta = await loadDoc(body.d, body.t);
  if (!meta) return fail('This signing link is invalid.', 404);
  if (meta.status === 'draft') return fail("This document isn't ready to sign yet.", 409);
  if (meta.status !== 'sent') return fail('This document has already been signed.', 409);
  if (body.consent !== true) return fail('Please agree to sign electronically.');

  const adoptedName = winAnsi(body.name).trim();
  if (!adoptedName) return fail('Type your full name.');
  let sigPng;
  try { sigPng = dataUrlToBytes(body.signature); } catch (e) { return fail(e.message); }

  const now = new Date().toISOString();
  const values = {};
  for (const [i, f] of meta.fields.entries()) {
    if (f.role !== 'signer') continue;
    if (f.type === 'signature') values[i] = { signaturePng: sigPng };
    else if (f.type === 'name') values[i] = { text: adoptedName };
    else if (f.type === 'date') values[i] = { text: fmtDate(now) };
    else {
      const t = winAnsi(body.values?.[i]).trim();
      if (!t) return fail(`Fill in "${f.label || 'every field'}".`);
      values[i] = { text: t };
    }
  }

  const st = store();
  const sent = new Uint8Array(await st.get(`${meta.id}/sent.pdf`, { type: 'arrayBuffer' }));
  if (sha256(sent) !== meta.sentHash) return fail('Document integrity check failed. Please contact the sender.', 500);

  const { ip, ua } = who(req, context);
  meta.events.push({ at: now, label: 'Consented to electronic records and signatures', ip, ua });
  meta.events.push({ at: now, label: `Signed by ${adoptedName} <${meta.signer.email}>`, ip, ua });

  const pdf = await PDFDocument.load(sent);
  await stampFields(pdf, meta.fields, values);
  await appendCertificate(pdf, meta);
  pdf.setModificationDate(new Date(now));
  const signed = await pdf.save();

  meta.status = 'completed';
  meta.completedAt = now;
  meta.signedName = adoptedName;
  meta.signedHash = sha256(signed);
  await st.set(`${meta.id}/signed.pdf`, signed);
  await st.set(`${meta.id}/signer-sig.png`, sigPng);
  meta.signerSigVec = cleanSigVec(body.signatureVec);
  await saveMeta(meta);

  // Email both parties the signed copy.
  const origin = appOrigin(req);
  const link = signUrl(origin, meta);
  const attachments = [{ filename: fileName(meta, '-signed'), content: Buffer.from(signed).toString('base64') }];
  const footer = `<p style="color:#626669;font-size:12px">Signed ${esc(now)} UTC · Document ID ${esc(meta.id)}<br>SHA-256 of the signed PDF: <code>${esc(meta.signedHash)}</code></p>`;
  const results = await Promise.allSettled([
    sendEmail({
      to: `${meta.signer.name} <${meta.signer.email}>`, replyTo: meta.sender.email, attachments,
      subject: `Signed: ${meta.title}`,
      html: emailShell(`<p>Thanks, ${esc(adoptedName.split(' ')[0])}. <strong>${esc(meta.title)}</strong> is fully signed. Your copy is attached.</p>${button(link, 'View the signed document')}${footer}`, origin),
    }),
    sendEmail({
      to: `${meta.sender.name} <${meta.sender.email}>`, replyTo: meta.signer.email, attachments,
      subject: `${adoptedName} signed: ${meta.title}`,
      html: emailShell(`<p><strong>${esc(adoptedName)}</strong> (${esc(meta.signer.email)}) signed <strong>${esc(meta.title)}</strong>. The signed copy is attached.</p>${button(link, 'View the signed document')}${footer}`, origin),
    }),
  ]);
  const failed = results.filter((r) => r.status === 'rejected');
  failed.forEach((r) => console.error('esign email failed', r.reason));
  return json({ ok: true, emailed: failed.length === 0 });
}

export default async (req, context) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/esign\/?/, '');
  const q = url.searchParams;
  try {
    if (req.method === 'GET' && route === 'doc') return await getDoc(req, context, q);
    if (req.method === 'GET' && route === 'pdf') return await getPdf(q);
    if (req.method === 'POST' && route === 'sign') return await sign(req, context);

    // Everything below is Andrew-only.
    if (env('ESIGN_ADMIN_PASSWORD').length < 12)
      return fail('ESIGN_ADMIN_PASSWORD is missing or under 12 characters on this deploy. Add it in Netlify, then redeploy.', 503);
    if (!isAdmin(req)) return fail('Wrong password.', 401);
    if (req.method === 'GET' && route === 'list') return await list();
    if (req.method === 'POST' && route === 'create') return await create(req, context);
    if (req.method === 'POST' && route === 'send') return await sendLink(req);
    if (req.method === 'POST' && route === 'countersign') return await countersign(req, context);
    if (req.method === 'POST' && route === 'delete') return await remove(req);
    return fail('Not found.', 404);
  } catch (e) {
    console.error(e);
    return fail(e.message || 'Something went wrong.', 500);
  }
};
