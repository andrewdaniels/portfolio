// Where the proposal and signing app lives. The app (dashboard, /proposal, /sign and their API) is
// served from the same Netlify site as the portfolio, under the domain alias platform.andrewdaniels.design.
// netlify.toml sends the old andrewdaniels.design/sign/* and /proposal/* links there.
import { env } from './esign.mjs';

export const SITE_ORIGIN = 'https://andrewdaniels.design';
export const DEFAULT_APP_ORIGIN = 'https://platform.andrewdaniels.design';

// Origin for links in emails and API responses. On the live domains (andrewdaniels.design, www, platform)
// it's always the platform subdomain, so a request that arrives on the portfolio domain (the inquiry form,
// an old bookmark) still hands out platform links. Locally and on deploy previews it stays on that host.
// APP_ORIGIN overrides the default if the app ever moves again.
export function appOrigin(req) {
  const url = new URL(req.url);
  if (url.hostname === 'andrewdaniels.design' || url.hostname.endsWith('.andrewdaniels.design')) {
    return env('APP_ORIGIN', DEFAULT_APP_ORIGIN).replace(/\/$/, '');
  }
  return url.origin;
}
