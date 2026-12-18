// Client folders: /portal/f/<clientId>/<path>. Only that client's signed-in team (or Andrew, with the
// cookie the dashboard sets) can open them. Relative links inside an uploaded HTML deck keep working
// because every file in the folder lives under the same prefix.
import { portalStore, clientSession, isOwnerCookie } from '../lib/portal.mjs';

export const config = { path: '/portal/f/*' };

const TYPES = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf',
  otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', pdf: 'application/pdf', txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', zip: 'application/zip', fig: 'application/octet-stream',
};
const PAGES = {
  access: ['You don\u2019t have access to this page', 'This belongs to a project your account isn\u2019t part of. You might be signed in with a different email, or the link could be for another client\u2019s work.', 'If you think you should have access, reply to Andrew\u2019s email and he\u2019ll add you.'],
  missing: ['This page isn\u2019t here', 'The file may have been moved or removed, or the link might be incomplete.', 'Head back to your portal to find the latest files.'],
};
// A friendly page instead of plain text. Both cases answer 404, so nobody learns whether another client's file exists.
const deny = (status, msg, kind = 'missing') => {
  const [title, body, hint] = PAGES[kind];
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title} · Andrew Daniels Design</title>
<link rel="icon" type="image/png" href="/sign/favicon-64.png"><script src="/sign/theme.js"></script>
<link rel="stylesheet" href="/sign/esign.css"><link rel="stylesheet" href="/portal/portal.css">
<style>
.deny{text-align:left}
.deny-mark{width:56px;height:56px;border-radius:50%;margin:4px 0 20px;display:grid;place-items:center;color:var(--err);
  border:1.5px solid var(--err);background:color-mix(in srgb,var(--err) 30%,transparent);box-shadow:0 4px 18px color-mix(in srgb,var(--err) 45%,transparent)}
.deny h1{text-wrap:balance}.deny p{text-wrap:pretty}
.deny-mark svg{width:24px;height:24px}
.deny .muted{margin-bottom:10px}.deny .hint{font-size:13px;color:var(--faint);margin:0 0 22px}
.deny .acts{display:grid;gap:10px}
</style></head>
<body class="admin wide locked">
<header class="top dash-top portal-top"><a class="dash-title" href="/portal/"><img class="avatar" src="/sign/icon-256.png" alt="">Client portal</a></header>
<main class="wrap"><div class="login"><div class="login-art" id="art"></div>
<div class="card login-card deny" role="alert">
<div class="deny-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M7 7l10 10M17 7 7 17"/></svg></div>
<h1>${title}</h1><p class="muted">${body}</p><p class="hint">${hint}</p>
<div class="acts"><a class="btn block" href="/portal/">Go to your portal</a>
${kind === 'access' ? '<button class="btn ghost block" type="button" id="switch">Sign in with a different email</button>' : ''}</div>
<p class="login-foot">Andrew Daniels Design</p></div></div></main>
<script type="module">
import { LOGIN_ART } from '/sign/login-art.js';
document.getElementById('art').innerHTML = LOGIN_ART;
document.getElementById('switch')?.addEventListener('click', async () => {
  await fetch('/api/portal/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  location.href = '/portal/';
});
</script></body></html>`;
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
};

export default async (req) => {
  const url = new URL(req.url);
  const m = /^\/portal\/f\/([a-f0-9]{18})\/(.*)$/.exec(url.pathname);
  if (!m) return deny(404, 'Not found.');
  const [, clientId, raw] = m;
  let path;
  try { path = decodeURIComponent(raw); } catch { return deny(404, 'Not found.'); }
  if (!path || path.endsWith('/')) path += 'index.html';
  if (path.split('/').some((s) => s === '..' || s === '.')) return deny(404, 'Not found.');

  const st = portalStore();
  // A presentation's share image is public, so link previews (iMessage, Slack, LinkedIn) can show it.
  const isCover = /^[^/]+\/_cover\.png$/.test(path);
  if (!isCover && !isOwnerCookie(req)) {
    const s = await clientSession(req, async () => ({}));
    if (!s) {
      const login = new URL(`/portal/?next=${encodeURIComponent(url.pathname)}`, url);
      // Signed out on a presentation: a small page with the deck's title and first-slide image for link
      // previews, which sends people on to sign in. Nothing else of the deck is shown.
      const deck = /^([^/]+)\/index\.html$/.exec(path)?.[1];
      const share = deck && await shareMeta(st, clientId, deck, url);
      if (share) return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${share.title}</title>${share.tags}`
        + `<meta http-equiv="refresh" content="0;url=${esc(login.href)}"></head><body><a href="${esc(login.href)}">Sign in to view ${share.title}</a></body></html>`,
        { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
      return Response.redirect(login, 302);
    }
    if (!s.clientIds.includes(clientId)) return deny(404, 'Not found.', 'access');
  }
  let res = await st.getWithMetadata(`files/${clientId}/${path}`, { type: 'arrayBuffer' });
  // A folder link without the trailing slash: send it to the folder so relative links resolve.
  if (!res && !/\.[a-z0-9]+$/i.test(path) && await st.getMetadata(`files/${clientId}/${path}/index.html`)) {
    return Response.redirect(new URL(url.pathname + '/', url), 301);
  }
  if (!res) return deny(404, 'Not found.');
  const ext = (/\.([a-z0-9]+)$/i.exec(path)?.[1] || '').toLowerCase();
  let body = res.data;
  // Signed in on a presentation: add the share tags to its index.html too, unless the deck has its own.
  const deck = /^([^/]+)\/index\.html$/.exec(path)?.[1];
  if (deck) {
    const html = new TextDecoder().decode(body);
    if (!/property=["']og:image/i.test(html)) {
      const share = await shareMeta(st, clientId, deck, url, html);
      if (share) body = html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}${share.tags}`);
    }
  }
  if (isCover) return new Response(body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex' } });
  return new Response(body, {
    headers: {
      'Content-Type': TYPES[ext] || res.metadata?.type || 'application/octet-stream',
      'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Open Graph and Twitter tags for a presentation with a saved _cover.png; null when it has none.
async function shareMeta(st, clientId, deck, url, html) {
  if (!await st.getMetadata(`files/${clientId}/${deck}/_cover.png`)) return null;
  if (html === undefined) html = await st.get(`files/${clientId}/${deck}/index.html`, { type: 'text' }).catch(() => '') || '';
  const raw = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() || deck.replace(/[-_]+/g, ' ');
  const title = esc(raw.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
  const img = esc(new URL(`/portal/f/${clientId}/${encodeURIComponent(deck)}/_cover.png`, url).href);
  const page = esc(new URL(`/portal/f/${clientId}/${encodeURIComponent(deck)}/`, url).href);
  const tags = `<meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:url" content="${page}">`
    + `<meta property="og:image" content="${img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`
    + `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:image" content="${img}">`;
  return { title, tags };
}
