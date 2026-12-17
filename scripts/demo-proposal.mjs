// Creates a demo proposal (Unsocial Social Scheduler, $20,000, 3 weeks) so you can click through
// the whole flow: proposal → comments → accept → MSA + SOW → countersign → client signs.
//
//   npm run demo                         # local `netlify dev` (http://localhost:8888)
//   npm run demo -- https://platform.andrewdaniels.design
//
// Reads ESIGN_ADMIN_PASSWORD and ESIGN_SENDER_EMAIL from the environment or .env.
// The demo "client" email is your own ESIGN_SENDER_EMAIL, so nothing ever goes to a real client.
// It is saved as a draft: nothing is emailed until you press Send in the dashboard.
import { readFileSync, existsSync } from 'node:fs';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
const base = (process.argv[2] || 'http://localhost:8888').replace(/\/$/, '');
const pw = process.env.ESIGN_ADMIN_PASSWORD;
const me = process.env.ESIGN_SENDER_EMAIL;
if (!pw || !me) {
  console.error('Set ESIGN_ADMIN_PASSWORD and ESIGN_SENDER_EMAIL (in .env or your shell) first.');
  process.exit(1);
}

const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const proposal = {
  title: 'Unsocial Social Scheduler',
  subtitle: 'Design and build of a social scheduling app, from first sketch to a working beta, in three weeks.',
  client: {
    name: 'Andrew Daniels', email: me, company: 'Northpeak Media',
    title: 'Founder', legalName: 'Northpeak Media LLC', entity: 'a Texas limited liability company',
    address: '100 Congress Avenue, Austin, TX 78701',
  },
  intro: 'Northpeak runs social for a dozen small brands, and today that means spreadsheets, screenshots and a lot of copy and paste. Unsocial Social Scheduler puts it in one place: write a post once, preview it per channel, drop it on a calendar and let it publish on time.\n\nThis proposal covers the product design and the first working build, so your team can run real campaigns on it by the end of week three.',
  sections: [
    { id: 's1', heading: 'Goals', body: '- Plan a month of posts across channels in one calendar\n- Cut the time to schedule a post to under a minute\n- Give clients a simple way to review and approve posts\n- Launch a working beta the team uses every day' },
    { id: 's2', heading: 'Scope of work', body: '**Design system.** Color, type, spacing and the core components, in Figma and in code.\n\n**Product design.** Composer with per-channel previews, content calendar (month and week), approval links for clients, connected accounts and settings. Desktop and mobile.\n\n**Build.** A working web app with scheduling, the calendar, approvals and publishing to two channels.\n\n- Two rounds of revisions per phase\n- A short check-in twice a week' },
    { id: 's3', heading: 'How we will work', body: 'We start with a kickoff call and a shared Figma file. You will see progress every few days, comment right on the designs, and have a clickable prototype by the end of week one.' },
  ],
  timeline: [
    { phase: 'Discovery and foundations', duration: 'Week 1', detail: 'Kickoff, user flows, design system and the composer.' },
    { phase: 'Core product', duration: 'Week 2', detail: 'Calendar, approvals, accounts and settings, designed and built.' },
    { phase: 'Polish and launch', duration: 'Week 3', detail: 'Publishing, states, QA, beta launch and handoff.' },
  ],
  pricing: {
    currency: 'USD',
    items: [
      { item: 'Discovery and design system', detail: 'Flows, foundations and components', amount: 5000 },
      { item: 'Product design and build', detail: 'Composer, calendar, approvals, accounts', amount: 11000 },
      { item: 'Launch and handoff', detail: 'Publishing, QA, beta launch, documentation', amount: 4000 },
    ],
    terms: '50% due on signing, before work begins. 50% due on delivery of the final deliverables.',
  },
  validUntil: in30,
  agreement: {
    revisions: 2, hourlyRate: 150,
    outOfScope: 'Native iOS or Android apps, channels beyond the first two, copywriting, and ongoing support after handoff.',
    clientInputs: 'brand assets, access to the social accounts used for testing, and availability for a kickoff call and timely feedback.',
    specificTerms: '',
  },
};

const res = await fetch(`${base}/api/proposals/save`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${pw}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ proposal }),
});
const out = await res.json().catch(() => ({}));
if (!res.ok) { console.error(`Failed (${res.status}): ${out.error || 'unknown error'}`); process.exit(1); }
console.log(`Demo proposal created as a draft.

  Dashboard:   ${base}/sign/admin/#proposal/${out.id}
  Client view: ${out.url}

Press "Send to client" in the dashboard to email it to ${me} (you), then open the link,
comment, accept, and finish the signing from the dashboard.`);
