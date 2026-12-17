// Engagement packages for the inquiry form. One file feeds both the form on the site
// (src/components/ContactDialog.astro) and the inquiry API (netlify/functions/proposals.mjs),
// so a price or a phase only has to change here.
//
// Each phase runs from business day `from` to business day `to` (1 = the first day of work).

export const SCOPES = [
  { id: 'build', label: 'Design + development', short: 'Design and build, deployed' },
  { id: 'design', label: 'Design only', short: 'Design, prototype and handoff' },
];

export const PACKAGES = [
  // ---------------------------------------------------------------- design + development
  {
    id: 'build-1w', scope: 'build', length: '1 week', days: 5, name: 'Launch sprint',
    price: 8000,
    blurb: 'Redesign and ship in one week. Design, build and deploy one product or site, end to end.',
    includes: ['Kickoff and audit', 'Redesign of the core flows', 'Built and deployed to production'],
    phases: [
      { name: 'Kickoff and audit', from: 1, to: 1, detail: 'A call to agree on goals, then a review of what exists today.' },
      { name: 'Design', from: 1, to: 2, detail: 'The new direction and the core screens, reviewed with you each day.' },
      { name: 'Build', from: 3, to: 4, detail: 'Built with Claude Code on your stack or a new one.' },
      { name: 'Launch', from: 5, to: 5, detail: 'Deployed to production, with a walkthrough and handoff.' },
    ],
  },
  {
    id: 'build-2w', scope: 'build', length: '2 weeks', days: 10, name: 'Launch plus',
    price: 10000,
    blurb: 'The same redesign and launch, with room for more flows, a design system and a round of polish.',
    includes: ['Everything in the 1 week sprint', 'Design system foundations', 'More flows and a polish round'],
    phases: [
      { name: 'Kickoff and audit', from: 1, to: 2, detail: 'Goals, a review of the product and where it gets stuck.' },
      { name: 'Design system and design', from: 2, to: 5, detail: 'Foundations, components and the redesigned flows.' },
      { name: 'Build', from: 6, to: 9, detail: 'Built and reviewed with you as it comes together.' },
      { name: 'Launch', from: 10, to: 10, detail: 'Deployed to production, with a walkthrough and handoff.' },
    ],
  },
  {
    id: 'build-1m', scope: 'build', length: '1 month', days: 20, name: 'Full-time partner',
    price: 12000, priceMax: 16000,
    blurb: 'A full month of full-time design and build: a whole product or platform, designed, built and launched.',
    includes: ['Full-time, dedicated to your product', 'Design system and full product design', 'Built, launched and iterated'],
    phases: [
      { name: 'Kickoff and discovery', from: 1, to: 3, detail: 'Goals, users, an audit and a plan for the month.' },
      { name: 'Design system and design', from: 3, to: 9, detail: 'Foundations, components and every key flow.' },
      { name: 'Build', from: 8, to: 17, detail: 'Built in weekly slices, with a demo at the end of each week.' },
      { name: 'Launch and iterate', from: 18, to: 20, detail: 'Deployed to production, then refined from real use.' },
    ],
  },
  // ---------------------------------------------------------------- design only
  {
    id: 'design-1w', scope: 'design', length: '1 week', days: 5, name: 'Design sprint',
    price: 3000,
    blurb: 'A focused week to redesign your core flows, with a clickable prototype your team can build from.',
    includes: ['Kickoff and audit', 'Redesign of the core flows', 'Clickable prototype and handoff'],
    phases: [
      { name: 'Kickoff and audit', from: 1, to: 1, detail: 'A call to agree on goals, then a review of what exists today.' },
      { name: 'Explore', from: 2, to: 3, detail: 'Directions for the core flows, reviewed with you.' },
      { name: 'Refine', from: 4, to: 4, detail: 'The chosen direction, polished across every state.' },
      { name: 'Prototype and handoff', from: 5, to: 5, detail: 'A clickable prototype and Figma files ready to build.' },
    ],
  },
  {
    id: 'design-2w', scope: 'design', length: '2 weeks', days: 10, name: 'Full redesign',
    price: 5000,
    blurb: 'A complete redesign of your product on a design system your team and AI tools can build on.',
    includes: ['Everything in the 1 week sprint', 'Design system foundations', 'DESIGN.md and design rules for AI tools'],
    phases: [
      { name: 'Kickoff and audit', from: 1, to: 2, detail: 'Goals, a review of the product and where it gets stuck.' },
      { name: 'Design system', from: 3, to: 5, detail: 'Color, type, spacing and core components.' },
      { name: 'Redesign', from: 5, to: 8, detail: 'Every key flow on the new system, with all of its states.' },
      { name: 'Prototype and handoff', from: 9, to: 10, detail: 'Prototype, Figma library and a DESIGN.md.' },
    ],
  },
  {
    // Placeholder price: Andrew hasn't set the design-only month yet.
    id: 'design-1m', scope: 'design', length: '1 month', days: 20, name: 'Design partner',
    price: 8000, priceMax: 10000,
    blurb: 'A full month of full-time product design: research, a complete design system and every flow.',
    includes: ['Full-time, dedicated to your product', 'Research and a complete design system', 'Every flow, prototyped and documented'],
    phases: [
      { name: 'Kickoff and research', from: 1, to: 4, detail: 'Goals, users, an audit and a plan for the month.' },
      { name: 'Design system', from: 4, to: 8, detail: 'Foundations and a full component library.' },
      { name: 'Product design', from: 8, to: 17, detail: 'Every key flow, reviewed with you each week.' },
      { name: 'Prototype and handoff', from: 18, to: 20, detail: 'Prototype, Figma library, DESIGN.md and a walkthrough.' },
    ],
  },
];

export const packageById = (id) => PACKAGES.find((p) => p.id === id) || null;

const k = (n) => (n % 1000 ? `$${n.toLocaleString('en-US')}` : `$${n / 1000}k`);
/** "$8,000", or "$12k–$16k" for a range. */
export const priceLabel = (p) => (p.priceMax ? `${k(p.price)}–${k(p.priceMax)}` : `$${p.price.toLocaleString('en-US')}`);

/** Calendar days between an inquiry and the first day of work (moved to the next working day). */
export const LEAD_DAYS = 3;

// Days off: weekends, New Year's Day, July 4th and Christmas Day.
const HOLIDAYS = ['01-01', '07-04', '12-25'];
const isWeekend = (d) => d.getUTCDay() === 0 || d.getUTCDay() === 6 || HOLIDAYS.includes(d.toISOString().slice(5, 10));
/** The first working day at least LEAD_DAYS calendar days after `from` (dates are handled as UTC calendar days). */
export function startDate(from = new Date()) {
  const d = new Date(Date.UTC(from.getFullYear(), from.getMonth(), from.getDate()));
  d.setUTCDate(d.getUTCDate() + LEAD_DAYS);
  while (isWeekend(d)) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}
/** Business day `n` of the project (1 = the start date). */
export function workDay(start, n) {
  const d = new Date(start);
  for (let i = 1; i < n; ) { d.setUTCDate(d.getUTCDate() + 1); if (!isWeekend(d)) i++; }
  return d;
}
/** Each phase with its real start and end dates. */
export const schedule = (pkg, start) =>
  pkg.phases.map((ph) => ({ ...ph, start: workDay(start, ph.from), end: workDay(start, ph.to) }));
