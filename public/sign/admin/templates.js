// Starting points for new proposals. Amounts are left blank on purpose: set the price for each client.
const t = (o) => o;

export const TEMPLATES = [
  t({
    id: 'design-system',
    name: 'Design system overhaul',
    blurb: 'Foundations, components, DESIGN.md and a living style guide, plus primary flows.',
    title: 'Design system overhaul',
    subtitle: 'A design system your team and your AI tools can build on, with the primary flows rebuilt on top of it.',
    intro: 'Your product has grown faster than its design language. Screens drift, components get rebuilt, and every new feature starts from scratch.\n\nThis engagement gives you one system: foundations, components and clear rules, documented for designers, engineers and the AI tools you build with. We then prove it out on your primary flows and a landing page.',
    sections: [
      { heading: 'Goals', body: '- One source of truth for color, type, spacing and components\n- Faster, more consistent feature work across web and mobile\n- AI coding tools that build on-system UI by default\n- Primary flows and a landing page rebuilt on the new system' },
      { heading: 'Scope of work', body: '**Audit.** A review of the current product, components and patterns, and where they drift.\n\n**Foundations.** Color, type, spacing, grid, radius and elevation as design tokens.\n\n**Components.** Core components with their variants and states, in Figma.\n\n**Primary flows.** The most important flows for web or mobile, redesigned on the new system.\n\n**Landing page.** A landing page that uses the new system.' },
      { heading: 'Deliverables', body: '- Figma design system library\n- Living style guide document\n- DESIGN.md file and design rules for AI coding tools\n- Redesigned primary flows\n- Landing page design\n- Handoff walkthrough' },
    ],
    timeline: [
      { phase: 'Audit and foundations', duration: 'Week 1', detail: 'Kickoff, audit, tokens and foundations.' },
      { phase: 'Components', duration: 'Week 2', detail: 'Core components, variants and states.' },
      { phase: 'Flows and landing page', duration: 'Week 3', detail: 'Primary flows and the landing page on the new system.' },
      { phase: 'Documentation and handoff', duration: 'Week 4', detail: 'Living style guide, DESIGN.md, design rules and walkthrough.' },
    ],
    items: [
      { item: 'Audit and foundations', detail: 'Review, tokens and foundations' },
      { item: 'Component library', detail: 'Core components with variants and states' },
      { item: 'Flows and landing page', detail: 'Primary flows and a landing page' },
      { item: 'Documentation', detail: 'Living style guide, DESIGN.md and design rules' },
    ],
    outOfScope: 'Front-end or back-end development, copywriting, brand identity or logo work, and ongoing support after handoff.',
  }),
  t({
    id: 'mobile',
    name: 'Full mobile redesign',
    blurb: 'iOS and Android redesign with design system guidelines, rules and a DESIGN.md.',
    title: 'Mobile app redesign',
    subtitle: 'A full redesign of the mobile app, built on a design system your team can keep extending.',
    intro: 'The app works, but it no longer feels like one product. This redesign brings every screen onto one system, tightens the key flows, and documents the rules so the next feature looks like it belongs.',
    sections: [
      { heading: 'Goals', body: '- A calm, consistent app that feels native on iOS and Android\n- Key flows that are faster and easier to finish\n- A design system and rules the team can build on without me' },
      { heading: 'Scope of work', body: '**Research and audit.** Current app review, analytics and pain points.\n\n**Design system.** Foundations and components for mobile, with guidelines for usage.\n\n**Redesign.** Onboarding, home and the key flows, with empty, loading, error and success states.\n\n**Prototype.** A clickable prototype for review and testing.' },
      { heading: 'Deliverables', body: '- Design system guidelines\n- Living design system document\n- Design rules\n- DESIGN.md file for AI coding tools\n- Redesigned screens for iOS and Android\n- Clickable prototype and handoff' },
    ],
    timeline: [
      { phase: 'Discovery', duration: 'Week 1', detail: 'Kickoff, audit and key flows.' },
      { phase: 'Design system', duration: 'Week 2', detail: 'Foundations, components and guidelines.' },
      { phase: 'Redesign', duration: 'Weeks 3 to 4', detail: 'Screens, states and prototype.' },
      { phase: 'Documentation and handoff', duration: 'Week 5', detail: 'Living document, design rules, DESIGN.md and walkthrough.' },
    ],
    items: [
      { item: 'Discovery and audit', detail: 'App review and key flows' },
      { item: 'Mobile design system', detail: 'Foundations, components and guidelines' },
      { item: 'App redesign', detail: 'Screens, states and prototype' },
      { item: 'Documentation', detail: 'Living document, design rules and DESIGN.md' },
    ],
    outOfScope: 'Native iOS or Android development, copywriting, App Store assets, and ongoing support after handoff.',
  }),
  t({
    id: 'web-app',
    name: 'Web application',
    blurb: 'App shell, primary flows and states, with a design system and DESIGN.md.',
    title: 'Web application design',
    subtitle: 'The design of your web app, from the app shell to the primary flows, on a system that scales.',
    intro: 'This engagement designs the core of your web application: the shell your users live in, the flows that matter most, and the system underneath that keeps every new screen consistent.',
    sections: [
      { heading: 'Goals', body: '- A clear, fast app shell and navigation\n- Primary flows that users finish without help\n- A design system and documentation the team can build from' },
      { heading: 'Scope of work', body: '**Design system.** Foundations and core components with variants and states.\n\n**App shell.** Navigation, layout, primary and secondary pages, and modals, on desktop and mobile.\n\n**Primary flows.** The key user flows, with empty, loading, error and success states.\n\n**Prototype.** A clickable prototype for review.' },
      { heading: 'Deliverables', body: '- Figma design system and app screens\n- Living style guide document\n- DESIGN.md file and design rules for AI coding tools\n- Clickable prototype\n- Handoff walkthrough' },
    ],
    timeline: [
      { phase: 'Discovery and foundations', duration: 'Week 1', detail: 'Kickoff, flows, foundations and components.' },
      { phase: 'App shell and flows', duration: 'Week 2', detail: 'Pages, modals and primary flows.' },
      { phase: 'States, prototype and handoff', duration: 'Week 3', detail: 'States, prototype, documentation and walkthrough.' },
    ],
    items: [
      { item: 'Design system', detail: 'Foundations and core components' },
      { item: 'App shell and flows', detail: 'Pages, modals and primary flows' },
      { item: 'Prototype and documentation', detail: 'Prototype, style guide and DESIGN.md' },
    ],
    outOfScope: 'Front-end or back-end development, copywriting, and ongoing support after handoff.',
  }),
  t({
    id: 'landing',
    name: 'Landing page in Claude Design',
    blurb: 'An interactive landing page designed and built in Claude Design.',
    title: 'Landing page in Claude Design',
    subtitle: 'An interactive landing page, designed and built in Claude Design, ready to publish.',
    intro: 'A landing page that explains the product in seconds and feels alive. I design and build it directly in Claude Design, drawing on references you love, with real interactions instead of static mockups.',
    sections: [
      { heading: 'Goals', body: '- Explain the product and its value in the first screen\n- Interactive moments that show the product, not just describe it\n- A page you can publish and update yourself' },
      { heading: 'Scope of work', body: '**Direction.** A short moodboard and references to agree on the look and feel.\n\n**Design and build.** The full page built in Claude Design, responsive on desktop and mobile.\n\n**Interaction.** Hover states, motion and interactive product moments.\n\n**Publish.** Help publishing it to your domain, and a walkthrough for edits.' },
      { heading: 'Deliverables', body: '- Interactive landing page in Claude Design\n- Responsive desktop and mobile layouts\n- Published page or export, with a short guide for updates' },
    ],
    timeline: [
      { phase: 'Direction', duration: 'Days 1 to 2', detail: 'Kickoff, references and moodboard.' },
      { phase: 'Design and build', duration: 'Days 3 to 7', detail: 'The page in Claude Design, with interactions.' },
      { phase: 'Polish and publish', duration: 'Days 8 to 10', detail: 'Review, polish and publish.' },
    ],
    items: [
      { item: 'Direction', detail: 'References and moodboard' },
      { item: 'Landing page', detail: 'Designed and built in Claude Design' },
      { item: 'Publish and handoff', detail: 'Publishing and a guide for edits' },
    ],
    outOfScope: 'Copywriting, brand identity or logo work, back-end integrations, and ongoing support after launch.',
  }),
];
