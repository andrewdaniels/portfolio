# andrewdaniels.design

Andrew Daniels' portfolio. It's a static [Astro](https://astro.build) site deployed on Netlify. Every content file is Markdown or JSON, so it can be edited by hand or by Claude, and each push to `main` redeploys the site.

## Where things live

| What | File(s) | URL |
|---|---|---|
| Case studies | `src/content/projects/<slug>.md` | `/projects/<slug>` |
| Blog posts | `src/content/posts/<slug>.md` | `/blog/<slug>` |
| Feed updates ("shipped" shots) | `src/content/shots/<slug>.md` | `/feed` |
| Bio, stats, clients, socials | `src/data/site.json` | everywhere |
| Inquiry packages (prices, timelines) | `netlify/lib/packages.mjs` | Contact sheet, inquiry API |
| Work history | `src/data/work.json` | About sheet, home |
| Testimonials | `src/data/testimonials.json` | home |
| Images | `public/media/<project>/…` | `/media/…` |

## Common edits

- **New blog post:** add `src/content/posts/my-post.md` with `title`, `date` and `excerpt` front matter. It also shows up in the feed and the RSS feed.
- **New feed update:** add `src/content/shots/thing.md` with `title`, `date`, `images: [...]` and an optional `project: <slug>` link. Write the caption in the body.
- **New case study:** copy an existing project file. `order` sets its position. `status: "now"` puts it under "Building now". `draft: true` hides it.
- **Change the hero or bio copy:** edit `src/data/site.json`. The four hero quadrants are in `src/components/Hero.astro`.
- **Colors and fonts:** edit the tokens at the top of `src/styles/global.css`. Set `--font-display` to change the headline font.

## Run locally

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # outputs to dist/
```

## Notes

- Contact form submissions go to **Netlify Forms** (Netlify → Project → Forms) and to `POST /api/proposals/inquiry`, which creates the client as a draft proposal (marked "New inquiry" in `/sign/admin`) with the package's timeline and price, and emails Andrew a link to it.
- Old Webflow URLs keep working. `/projects/<slug>` is unchanged, and `/project`, `/about` and `/contact` are handled (see `netlify.toml`).

## E-signature tool

The proposal and signing app lives at **https://platform.andrewdaniels.design** (dashboard at `/sign/admin`, Andrew only, password-protected). It's the same Netlify site as the portfolio, with `platform.andrewdaniels.design` added as a domain alias, so it shares the Blobs stores and functions. `netlify.toml` sends old `andrewdaniels.design/sign/*` and `/proposal/*` links to the platform domain and portfolio pages on the platform domain back to the portfolio. Links in emails and API responses use `netlify/lib/origin.mjs` (set `APP_ORIGIN` to change the domain).

A small signing tool: Upload a PDF, drop signature, name, date and text fields on it, and get a private signing link for the client at `/sign/?d=…&t=…`. When the client signs, the signed PDF (with a certificate page holding the audit trail) is emailed to both of you.

- Code: `netlify/functions/esign.mjs` (API), `netlify/lib/esign.mjs` (PDF stamping, email), `public/sign/` (pages). Files are stored in Netlify Blobs (store `esign`).
- Env vars (Netlify → Project configuration → Environment variables, scope Functions): `ESIGN_ADMIN_PASSWORD` (12+ characters), `ESIGN_SENDER_EMAIL` (your address), `RESEND_API_KEY`. Optional: `ESIGN_FROM_EMAIL` (default `Andrew Daniels Design <sign@mail.uncomn.co>`; must be on a domain verified in Resend) and `ESIGN_SENDER_NAME`.
- Blue fields are yours: they're stamped with your signature, name or date before the link goes out. Orange fields are the signer's.
- Audit trail: SHA-256 of the uploaded and sent PDFs, IP and browser for each view, consent and signature, and the signer's identity via the emailed link. The final file's SHA-256 is in the completion email.

## Proposals

Proposals are written from chat and posted to `POST /api/proposals/save` (admin password as a Bearer token) as JSON:
`title`, `subtitle`, `client {name, email, company, title, legalName, entity, address}`, `intro`, `sections [{id, heading, body}]`, `timeline [{phase, duration, detail}]`,
`pricing {currency, items [{item, detail, amount}], terms}`, `validUntil` (YYYY-MM-DD),
`agreement {revisions, hourlyRate, outOfScope, clientInputs, specificTerms}`. Body text supports paragraphs, `- ` bullets and `**bold**`.

- `POST /api/proposals/send {id}` emails the client their private link (`/proposal/?p=…&t=…`).
- `GET /api/proposals/agreement?id=` previews that PDF before the client accepts.
- Clients comment on any section; Andrew gets an email and replies from the same page with `&admin=1`.
- Accepting builds one PDF: the Master Services Agreement (`netlify/lib/msa.mjs`) filled in with the client's details and the
  acceptance date, then the proposal as Exhibit A (Statement of Work), with one signature block. It creates a signing document that waits for Andrew's countersignature in `/sign/admin/`.

## Test proposals and signing locally

No Netlify deploy needed. Functions, Blobs storage and the dashboard all run on your machine.

1. `cp .env.example .env` and set a local `ESIGN_ADMIN_PASSWORD` and your `ESIGN_SENDER_EMAIL`.
   Leave `RESEND_API_KEY` out: emails are printed in the terminal instead of sent.
2. `npm run dev:netlify` (runs `netlify dev`; the first run downloads Netlify's local runtime).
3. In a second terminal, `npm run demo` creates a demo proposal (Unsocial Social Scheduler, $20,000, 3 weeks)
   and prints its dashboard and client links. The demo client is you, so nothing reaches a real client.
4. Open http://localhost:8888/sign/admin/, log in with your local password and click through:
   send, open the client link, comment, accept, add your signature, then sign as the client.

Local data lives in `.netlify/` and is separate from the live site. If your folder is linked to the Netlify
project (`netlify link`), `netlify dev` also loads the live site's environment variables, including the Resend
key, so emails would really send; values in `.env` take priority.
`npm run demo -- https://platform.andrewdaniels.design` creates the same demo on the live site as a draft.
