// Shared by netlify/functions/portal.mjs (the API) and portal-files.mjs (the client folders).
import { getStore } from '@netlify/blobs';
import { createHmac } from 'node:crypto';
import { env, sha256, safeEqual } from './esign.mjs';

const consistency = () => (process.env.NETLIFY_DEV === 'true' ? {} : { consistency: 'strong' });
export const portalStore = () => getStore({ name: 'portal', ...consistency() });

export const readCookie = (req, name) =>
  (req.headers.get('cookie') || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.[1] || '';

/** The email -> client ids index, rebuilt from the client records when it's missing. */
export async function emailIndex(rebuild) {
  return (await portalStore().get('index/emails.json', { type: 'json' })) || rebuild();
}

/** The signed-in client session for this request (the pl_s cookie), or null. */
export async function clientSession(req, rebuild) {
  const t = readCookie(req, 'pl_s');
  if (!t || t.length > 100) return null;
  const s = await portalStore().get(`session/${sha256(t)}.json`, { type: 'json' });
  if (!s || Date.parse(s.exp) < Date.now()) return null;
  const idx = await emailIndex(rebuild);
  return { ...s, clientIds: idx[s.email] || [] };
}

/** Andrew's short-lived cookie for opening client files from the dashboard: "<expiry>.<hmac>". */
export const ownerCookieValue = (exp) =>
  `${exp}.${createHmac('sha256', env('ESIGN_ADMIN_PASSWORD')).update(`portal-owner:${exp}`).digest('base64url')}`;
export function isOwnerCookie(req) {
  const v = readCookie(req, 'pl_o');
  const exp = Number(v.split('.')[0]);
  return env('ESIGN_ADMIN_PASSWORD').length >= 12 && exp > Date.now() && safeEqual(v, ownerCookieValue(exp));
}
