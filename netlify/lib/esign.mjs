// Shared helpers for the e-signature tool (netlify/functions/esign.mjs).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { FIGTREE_REGULAR, FIGTREE_BOLD } from './figtree.mjs';

/** Embeds Figtree (regular and bold) into a PDF, once per document. */
const fontCache = new WeakMap();
export async function figtree(pdf) {
  if (!fontCache.has(pdf)) {
    pdf.registerFontkit(fontkit);
    fontCache.set(pdf, Promise.all([
      pdf.embedFont(Buffer.from(FIGTREE_REGULAR, 'base64'), { subset: false }),
      pdf.embedFont(Buffer.from(FIGTREE_BOLD, 'base64'), { subset: false }),
    ]).then(([regular, bold]) => ({ regular, bold })));
  }
  return fontCache.get(pdf);
}

export const env = (k, d = '') => (globalThis.Netlify?.env?.get(k) ?? process.env[k] ?? d);

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const newId = () => randomBytes(9).toString('hex');
export const newToken = () => randomBytes(32).toString('base64url');

/** Constant-time string compare (hashes first so lengths never leak). */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const FIELD_TYPES = ['signature', 'name', 'date', 'text'];

export const CONSENT_TEXT =
  'I agree to use electronic records and signatures for this document. I understand my electronic signature ' +
  'is the legal equivalent of my handwritten signature and that I can download a copy of the signed document.';

function dataUrlToBytes(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) throw new Error('Signature must be a PNG image.');
  const bytes = Buffer.from(m[1], 'base64');
  if (bytes.length > 600_000) throw new Error('Signature image is too large.');
  return bytes;
}

export const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

/**
 * Draws values into field boxes. Fields use fractions of the page (0–1, origin top-left),
 * which is how the browser placed them on the pdf.js render.
 * values: { [fieldIndex]: { signaturePng?: Uint8Array, text?: string } }
 */
export async function stampFields(pdf, fields, values) {
  const { regular: font } = await figtree(pdf);
  const pages = pdf.getPages();
  const imgCache = new Map();
  for (const [i, f] of fields.entries()) {
    const v = values[i];
    if (!v) continue;
    const page = pages[f.page];
    if (!page) continue;
    const box = page.getCropBox();
    const x = box.x + f.x * box.width;
    const w = f.w * box.width;
    const h = f.h * box.height;
    const y = box.y + box.height - (f.y + f.h) * box.height;
    if (v.signaturePng) {
      let img = imgCache.get(v.signaturePng);
      if (!img) imgCache.set(v.signaturePng, (img = await pdf.embedPng(v.signaturePng)));
      const s = Math.min(w / img.width, h / img.height);
      const iw = img.width * s, ih = img.height * s;
      page.drawImage(img, { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih });
    } else if (v.text) {
      let size = Math.min(h * 0.7, 14);
      while (size > 5 && font.widthOfTextAtSize(v.text, size) > w - 2) size -= 0.5;
      page.drawText(v.text, { x: x + 1, y: y + (h - size * 0.72) / 2, size, font, color: rgb(0.06, 0.08, 0.09) });
    }
  }
}

/** Appends a "Certificate of completion" page with the audit trail. */
export async function appendCertificate(pdf, meta) {
  const { regular: font, bold } = await figtree(pdf);
  let page = pdf.addPage([612, 792]);
  const ink = rgb(0.06, 0.08, 0.09), soft = rgb(0.38, 0.4, 0.41);
  let y = 740;
  const line = (text, { f = font, size = 10, color = ink, gap = 6, x = 56 } = {}) => {
    const chunks = wrap(String(text), f, size, 556 - x);
    chunks.forEach((chunk, i) => {
      if (y < 60) { page = pdf.addPage([612, 792]); y = 740; }
      page.drawText(chunk, { x, y, size, font: f, color });
      y -= size + (i === chunks.length - 1 ? gap : 3);
    });
  };
  line('Certificate of completion', { f: bold, size: 18, gap: 14 });
  line(`Document: ${meta.title}`, { f: bold, size: 11 });
  line(`Document ID: ${meta.id}`, { color: soft });
  line(`Uploaded PDF SHA-256: ${meta.originalHash}`, { color: soft });
  line(`Sent PDF SHA-256: ${meta.sentHash}`, { color: soft, gap: 16 });

  line('Parties', { f: bold, size: 12, gap: 8 });
  line(`Sender: ${meta.sender.name} <${meta.sender.email}>`);
  line(`Signer: ${meta.signer.name} <${meta.signer.email}>`);
  line(`Signer identity: verified by access to a private signing link sent to the signer's email address.`, { color: soft, gap: 16 });

  line('Electronic records consent', { f: bold, size: 12, gap: 8 });
  line(`"${CONSENT_TEXT}"`, { color: soft, gap: 16 });

  line('Audit trail (UTC)', { f: bold, size: 12, gap: 8 });
  for (const e of meta.events) {
    line(`${e.at.replace('T', ' ').replace(/\.\d+Z$/, 'Z')}  ${e.label}`);
    if (e.ip || e.ua) line(`IP ${e.ip || 'unknown'}  ·  ${e.ua || ''}`, { size: 8, color: soft, gap: 8, x: 68 });
  }
  y -= 8;
  line('The SHA-256 of this final file is listed in the completion email sent to both parties.', { size: 8, color: soft });
}

function wrap(text, font, size, max) {
  const words = text.split(/\s+/);
  const out = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > max && cur) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}

/** Sanitises text so the standard Helvetica (WinAnsi) font can draw it. */
export const winAnsi = (s) =>
  String(s ?? '')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .slice(0, 200);

export { dataUrlToBytes, PDFDocument };

/** Sends an email through Resend's REST API. */
export async function sendEmail({ to, subject, html, text, attachments, replyTo, from }) {
  const key = env('RESEND_API_KEY');
  if (!key && process.env.NETLIFY_DEV === 'true') {
    // Local `netlify dev` without a Resend key: print the email instead of sending it.
    console.log(`\n[dev email] to: ${[].concat(to).join(', ')}\n[dev email] subject: ${subject}\n${[...String(html || '').matchAll(/href="([^"]+)"/g)].map((m) => `[dev email] link: ${m[1]}`).join('\n')}\n`);
    return { id: 'dev' };
  }
  if (!key) throw new Error('RESEND_API_KEY is not set.');
  const fallback = env('ESIGN_FROM_EMAIL', 'Andrew Daniels Design <sign@mail.uncomn.co>');
  const send = (sender) => fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: sender, to: Array.isArray(to) ? to : [to], reply_to: replyTo, subject, html, text, attachments }),
  });
  let res = await send(from || fallback);
  // A key limited to one domain refuses the branded address: send from the e-sign address instead.
  if (res.status === 403 && from && from !== fallback) {
    console.error(`Email from ${from} refused (${await res.text()}); sending from ${fallback}.`);
    const name = (from.match(/^\s*([^<]+?)\s*</) || [])[1];
    const addr = (fallback.match(/<([^>]+)>/) || [, fallback])[1];
    res = await send(name ? `${name} <${addr}>` : fallback);
  }
  if (!res.ok) throw new Error(`Email failed (${res.status}): ${await res.text()}`);
  return res.json();
}

export function emailShell(body, origin = 'https://platform.andrewdaniels.design') {
  return `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#101416;max-width:560px;margin:0 auto;padding:24px;line-height:1.5">
  <table role="presentation" style="border-collapse:collapse;margin-bottom:24px"><tr>
    <td style="padding:0 10px 0 0"><img src="${esc(origin)}/sign/icon-256.png" width="36" height="36" alt="" style="display:block;border-radius:9px"></td>
    <td style="font-weight:700;font-size:15px">Andrew Daniels Design</td></tr></table>
  ${body}
  <p style="color:#8d9296;font-size:12px;margin-top:32px">Andrew Daniels Design · <a href="https://andrewdaniels.design" style="color:#8d9296">andrewdaniels.design</a></p></div>`;
}

export const button = (href, label) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="background:#101416;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:600">${esc(label)}</a></p>`;

/** Like winAnsi, without the length cap (for long document text). */
export const winAnsiText = (s) =>
  String(s ?? '')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/•/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');

/**
 * Creates a signing document from generated PDF bytes and returns its meta.
 * With sender signature fields it starts as a draft, waiting for Andrew's countersignature
 * in the signing admin, which then emails the signer.
 */
export async function createSignDoc({ store, pdfBytes, title, signer, sender, message = '', fields, event }) {
  const now = new Date().toISOString();
  const meta = {
    id: newId(), token: newToken(), title, signer, sender, message, fields,
    status: fields.some((f) => f.role === 'sender' && f.type === 'signature') ? 'draft' : 'sent',
    createdAt: now, originalHash: sha256(pdfBytes), sentHash: sha256(pdfBytes),
    events: [{ at: now, ...event }],
  };
  await store.set(`${meta.id}/original.pdf`, pdfBytes);
  await store.set(`${meta.id}/sent.pdf`, pdfBytes);
  await store.setJSON(`${meta.id}/meta.json`, meta);
  return meta;
}
