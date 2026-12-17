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

  if (!isOwnerCookie(req)) {
    const s = await clientSession(req, async () => ({}));
    if (!s) return Response.redirect(new URL(`/portal/?next=${encodeURIComponent(url.pathname)}`, url), 302);
    if (!s.clientIds.includes(clientId)) return deny(404, 'Not found.');
  }
  const st = portalStore();
  let res = await st.getWithMetadata(`files/${clientId}/${path}`, { type: 'arrayBuffer' });
  // A folder link without the trailing slash: send it to the folder so relative links resolve.
  if (!res && !/\.[a-z0-9]+$/i.test(path) && await st.getMetadata(`files/${clientId}/${path}/index.html`)) {
    return Response.redirect(new URL(url.pathname + '/', url), 301);
  }
  if (!res) return deny(404, 'Not found.');
  const ext = (/\.([a-z0-9]+)$/i.exec(path)?.[1] || '').toLowerCase();
  return new Response(res.data, {
    headers: {
      'Content-Type': TYPES[ext] || res.metadata?.type || 'application/octet-stream',
      'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
