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
const deny = (status, msg) => new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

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
    if (!s.clientIds.includes(clientId)) return deny(404, 'Not found.');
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
