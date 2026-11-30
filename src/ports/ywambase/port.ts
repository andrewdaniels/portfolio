/**
 * Motion for the YWAM Base case study, ported from ywambase.com.
 * The markup lives in shadow roots (see Port.astro), so every query runs
 * across the hosts marked data-port="ywambase".
 */
import { onPortsReady, startWhenVisible, wait } from '../shared';

onPortsReady('ywambase', (roots) => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = <T extends Element = HTMLElement>(s: string) => roots.map((r) => r.querySelector<T>(s)).find(Boolean) as T | null;
  const $$ = <T extends Element = HTMLElement>(s: string, r?: ParentNode) =>
    (r ? [...r.querySelectorAll<T>(s)] : roots.flatMap((x) => [...x.querySelectorAll<T>(s)]));

  const SCREENS: Record<string, { t: string; img: string; d: string; tags: string[] }> = {
    home: { t: 'My Home', img: 'dashboard', d: 'A dashboard for the day: who is on base, what is booked, what needs you, and the announcements everyone should see.', tags: ['Configurable widgets', 'Today on base', 'Announcements'] },
    calendar: { t: 'Calendar', img: 'calendar', d: 'Prayer meetings, lectures, work duties and worship nights on one shared calendar, with day, week, month and agenda views.', tags: ['Events & meetings', 'Tasks', 'Room booking'] },
    school: { t: 'Schools', img: 'school', d: 'Each school gets its own overview: this week, outreaches, staff, chats and outstanding balances.', tags: ['DTS & secondary schools', 'Outreaches', 'School chats'] },
    students: { t: 'Students', img: 'students', d: 'Every applicant and student with program, phase, status, country and balance. Filter, sort and save the view you need.', tags: ['Saved views', 'Bulk actions', 'Balances'] },
    planning: { t: 'Planning', img: 'planning', d: 'A Gantt-style timeline for schools, outreaches, trips, events and tasks, with dependencies and assignees.', tags: ['Dependencies', 'People & teams', 'Month & year views'] },
    budget: { t: 'Finances', img: 'budget', d: 'Balance due, cash flow and spending by category at a glance, synced with your accounting.', tags: ['Budgets', 'Money in vs out', 'Upcoming bills'] },
    invoices: { t: 'Invoices', img: 'invoices', d: 'Every invoice with status, due date and amount. Students pay their balance online.', tags: ['Online payment', 'Overdue reminders', 'Expected bills'] },
    vehicles: { t: 'Transportation', img: 'vehicles', d: "Every vehicle's week at a glance, with reservations, drivers and approvals.", tags: ['Drag to reserve', 'Approvals', 'Driver assignments'] },
    meals: { t: 'Meals', img: 'meals', d: "Plan the week's menu, track sign-ups and food cost, and see which ingredients are short.", tags: ['Meal credits', 'Recipes & costs', 'Shopping list'] },
    maintenance: { t: 'Facilities', img: 'maintenance', d: 'Maintenance tickets with priority, owner and due date, plus meeting rooms and work duties.', tags: ['Tickets', 'Meeting rooms', 'Work duties'] },
    hospitality: { t: 'Hospitality', img: 'hospitality', d: 'A lodging calendar for every room, with stay requests, reservations and housekeeping.', tags: ['Stay requests', 'Housekeeping', 'Laundry'] },
    chat: { t: 'Messages', img: 'chat', d: 'Group and direct chats for schools, teams and outreaches, with shared files.', tags: ['Group chats', 'Direct messages', 'Shared files'] },
    feed: { t: 'Communication', img: 'feed', d: 'A feed of posts from your communities, plus announcements, meetings and tasks, next to chat, calendar and lodging.', tags: ['Feed', 'Announcements', 'Communities'] },
  };
  const TOUR = ['home', 'calendar', 'school', 'planning', 'budget', 'vehicles', 'meals', 'maintenance', 'hospitality', 'chat'];
  const MEDIA = '/media/ywambase/live/';
  const theme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

  /* ---------- hero: tilt flattens as it scrolls up, headline word swaps ---------- */
  const shot = $('#shot');
  if (shot && !reduce) {
    let start: number | null = null;
    const onScroll = () => {
      const top = shot.getBoundingClientRect().top;
      if (start === null) start = top;
      const p = Math.min(1, Math.max(0, (start - top) / 420));
      shot.style.setProperty('--tilt', `${14 - 14 * p}deg`);
      shot.style.setProperty('--sc', `${0.94 + 0.06 * p}`);
    };
    document.addEventListener('scroll', () => requestAnimationFrame(onScroll), { capture: true, passive: true });
    onScroll();
  }
  const sw = $('#swap .word');
  if (sw && !reduce) {
    const words = ['in one place.', 'on one calendar.', 'in one budget.', 'on one page.'];
    let wi = 0;
    setInterval(() => {
      wi = (wi + 1) % words.length;
      sw.animate([{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'translateY(-14px)', filter: 'blur(6px)' }], { duration: 280, easing: 'ease-in' }).onfinish = () => {
        sw.textContent = words[wi];
        sw.animate([{ opacity: 0, transform: 'translateY(14px)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
      };
    }, 3200);
  }

  /* ---------- marquee: duplicate for a seamless loop, strike items through one by one ---------- */
  const track = $('.track');
  if (track) {
    track.innerHTML += track.innerHTML;
    const chips = $$('.chip', track);
    let mi = 0;
    if (!reduce) setInterval(() => {
      chips.forEach((c) => c.classList.remove('struck'));
      chips[mi % (chips.length / 2)].classList.add('struck');
      chips[(mi % (chips.length / 2)) + chips.length / 2].classList.add('struck');
      mi++;
    }, 1400);
  }

  /* ---------- counters ---------- */
  const countUp = (el: HTMLElement) => {
    const end = +el.dataset.count!, t0 = performance.now(), dur = 1400;
    const f = (t: number) => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(end * e).toLocaleString('en-US'); if (p < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  };

  /* ---------- reveal + card scenes (each scene runs only while its card is on screen) ---------- */
  type Scene = { fn: (sc: Scene) => void; running?: boolean; alive?: boolean };
  const scenes: Record<string, Scene> = {};
  const io = new IntersectionObserver((es) => es.forEach((en) => {
    const el = en.target as HTMLElement;
    const sc = scenes[el.dataset.modal || ''];
    if (en.isIntersecting) {
      el.classList.add('in');
      if (!reduce) $$('[data-count]', el).forEach((c) => { if (!c.dataset.done) { c.dataset.done = '1'; countUp(c); } });
      if (sc && !reduce && !sc.running) { sc.running = true; sc.alive = true; sc.fn(sc); } else if (sc) sc.alive = true;
    } else if (sc) sc.alive = false;
  }), { threshold: 0.2 });
  $$('.rv, .card').forEach((el) => io.observe(el));
  if (!reduce) $$('.hero [data-count]').forEach(countUp);

  $$('.card').forEach((c) => c.addEventListener('pointermove', (e) => {
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', `${e.clientX - r.left}px`);
    c.style.setProperty('--my', `${e.clientY - r.top}px`);
  }));

  const loop = async (sc: Scene, step: () => Promise<void>) => { for (;;) { if (!sc.alive) { await wait(500); continue; } await step(); } };

  scenes.school = { fn: (sc) => { const wk = $('#wk')!, bar = $('#wkbar')!; let w = 6; loop(sc, async () => { await wait(2200); w = w >= 12 ? 5 : w + 1; wk.textContent = `Week ${w} of 12`; bar.style.setProperty('--v', `${(w / 12) * 100}%`); }); } };

  scenes.students = { fn: (sc) => {
    const flow = [['warning', 'Pending'], ['primary', 'Accepted'], ['success', 'Arrived']];
    loop(sc, async () => {
      await wait(1500);
      const rows = $$('.srow', $('#slist')!); const r = rows[Math.floor(Math.random() * rows.length)]; const p = r.querySelector('.pill')!;
      const i = flow.findIndex((f) => f[1] === p.textContent); const n = flow[(i + 1) % flow.length];
      p.className = `pill ${n[0]}`; p.textContent = n[1];
      r.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.025)' }, { transform: 'scale(1)' }], { duration: 450 });
    });
  } };

  scenes.planning = { fn: (sc) => { const c = $('#planCard')!; loop(sc, async () => { await wait(2600); c.style.transform = 'translateY(-6px)'; c.style.boxShadow = 'var(--shadow-3)'; await wait(1800); c.style.transform = ''; c.style.boxShadow = ''; }); } };

  const segs = $$<SVGCircleElement>('#budget .seg');
  const drawDonut = (on: boolean) => segs.forEach((s) => { const v = +s.dataset.v!; s.style.strokeDasharray = on ? `${v - 0.6} ${100 - v + 0.6}` : '0 100'; s.style.strokeDashoffset = `${-s.dataset.o!}`; });
  drawDonut(true);
  scenes.budget = { fn: (sc) => { drawDonut(false); requestAnimationFrame(() => requestAnimationFrame(() => drawDonut(true))); loop(sc, async () => { await wait(7000); drawDonut(false); await wait(900); drawDonut(true); }); } };

  scenes.invoices = { fn: (sc) => {
    const pill = $('#invPill')!, btn = $('#payBtn')!, amt = $('#balAmt')!;
    loop(sc, async () => {
      await wait(2000); btn.classList.add('go'); await wait(600); btn.classList.remove('go');
      pill.className = 'pill success'; pill.textContent = 'Paid'; amt.textContent = '$1,020';
      amt.animate([{ color: 'var(--secondary)' }, { color: 'inherit' }], { duration: 1200 });
      await wait(3000); pill.className = 'pill warning'; pill.textContent = 'Unpaid'; amt.textContent = '$2,270';
    });
  } };

  scenes.maintenance = { fn: (sc) => {
    const typed = $('#typed')!, mt = $('#mt')!;
    const reports = [
      ['Shower drain is slow', "Men's Dorm · Daniel Kim", 'neutral', 'Normal'],
      ['Ceiling fan rattling', 'W2 Dorm room · Josh Tavita', 'neutral', 'Low'],
      ['Hot water out in Main House', 'Main House · Daniel Kim', 'error', 'Urgent'],
      ['Door lock sticking', 'Classroom A · Josh Tavita', 'warning', 'High'],
    ];
    let ri = 0;
    loop(sc, async () => {
      const [txt, sub, cls, lab] = reports[ri++ % reports.length];
      typed.textContent = '';
      for (const ch of txt) { if (!sc.alive) break; typed.textContent += ch; await wait(55); }
      await wait(500);
      const t = document.createElement('div'); t.className = 'ticket new';
      t.innerHTML = `<span class="ck"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><div class="ti"><b>${txt}</b><small>${sub}</small></div><span class="pill ${cls}">${lab}</span>`;
      typed.textContent = ''; mt.children[0].after(t);
      await wait(1200);
      const open = $$('.ticket:not(.done)', mt); const last = open[open.length - 1];
      if (last) { last.classList.add('done'); const p = last.querySelector('.pill')!; p.className = 'pill success'; p.textContent = 'Done'; }
      await wait(1400);
      const all = $$('.ticket', mt);
      if (all.length > 3) { const old = all[all.length - 1]; old.style.opacity = '0'; old.style.transform = 'translateY(8px)'; await wait(400); old.remove(); }
    });
  } };

  scenes.vehicles = { fn: (sc) => {
    const grid = $('#wkgrid')!, cur = $('#cursor')! as unknown as HTMLElement, toast = $('#trToast')!, pill = $('#trPill')!;
    const cells = $$('span', grid).filter((s) => s.parentElement === grid);
    const place = (row: number, c0: number, c1: number, cls: string, label: string, sub: string) => {
      const a = cells[row * 8 + c0], b = cells[row * 8 + c1];
      const bar = document.createElement('div'); bar.className = `bar ${cls}`;
      bar.style.left = `${a.offsetLeft + 3}px`; bar.style.top = `${a.offsetTop + 6}px`; bar.style.width = `${b.offsetLeft + b.offsetWidth - a.offsetLeft - 6}px`;
      bar.innerHTML = `${label}<small>${sub}</small>`; grid.appendChild(bar);
    };
    const statics: [number, number, number, string, string, string][] = [[2, 1, 2, 'g', 'Alex M.', 'Airport'], [3, 4, 6, 'b', 'Sam W.', 'Site visit'], [4, 2, 3, 'g', 'Taylor R.', 'Delivery']];
    const staticBars = () => { $$('.bar', grid).forEach((b) => b.remove()); statics.forEach((s) => place(...s)); };
    staticBars(); addEventListener('resize', staticBars);
    loop(sc, async () => {
      staticBars(); toast.classList.remove('show'); pill.className = 'pill warning'; pill.textContent = 'Pending approval';
      const a = cells[1 * 8 + 3], b = cells[1 * 8 + 5];
      cur.style.transition = 'none'; cur.style.opacity = '0';
      cur.style.left = `${a.offsetLeft + a.offsetWidth / 2}px`; cur.style.top = `${a.offsetTop + a.offsetHeight + 40}px`;
      await wait(60); cur.style.transition = ''; cur.style.opacity = '1'; cur.style.top = `${a.offsetTop + a.offsetHeight / 2}px`;
      await wait(700);
      const bar = document.createElement('div'); bar.className = 'bar drag';
      bar.style.left = `${a.offsetLeft + 3}px`; bar.style.top = `${a.offsetTop + 6}px`; bar.innerHTML = 'Outreach team<small>Wed → Fri</small>'; grid.appendChild(bar);
      await wait(40);
      const w = b.offsetLeft + b.offsetWidth - a.offsetLeft - 6; bar.style.width = `${w}px`; cur.style.left = `${b.offsetLeft + b.offsetWidth - 10}px`;
      await wait(1100); cur.style.opacity = '0'; toast.classList.add('show'); bar.style.borderStyle = 'solid';
      await wait(1800); pill.className = 'pill success'; pill.textContent = 'Approved by Ruth M.'; bar.className = 'bar b'; bar.style.width = `${w}px`;
      await wait(2600);
    });
  } };

  scenes.meals = { fn: (sc) => { const n = $('#mealN')!, bar = $('#mealBar')!; let v = 70; loop(sc, async () => { await wait(700); v = v >= 115 ? 70 : Math.min(115, v + 1 + Math.floor(Math.random() * 4)); n.textContent = String(v); bar.style.setProperty('--v', `${(v / 115) * 100}%`); if (v === 115) await wait(2000); }); } };

  /* ---------- bento screens load ~900px before the card arrives ---------- */
  const loadImg = (img: HTMLImageElement) => { if (img.dataset.loaded) return; img.dataset.loaded = '1'; img.onload = () => img.classList.add('ld'); img.src = img.dataset.src!; if (img.complete) img.classList.add('ld'); };
  const cio = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { $$<HTMLImageElement>('img[data-src]', en.target).forEach(loadImg); cio.unobserve(en.target); } }), { rootMargin: '900px 0px' });
  $$('.crop').forEach((c) => cio.observe(c));

  /* ---------- cards open the full screen in the portfolio lightbox ---------- */
  $$('[data-modal]').forEach((c) => c.addEventListener('click', () => {
    const s = SCREENS[c.dataset.modal!]; if (!s) return;
    const lb = document.getElementById('lightbox') as HTMLDialogElement | null; if (!lb) return;
    const img = lb.querySelector('img')!; img.src = `${MEDIA}${s.img}-${theme()}.webp`; img.alt = `${s.t} screen in YWAM Base`;
    lb.showModal();
  }));

  /* ---------- before / after slider, with a one-time wiggle hint ---------- */
  const ba = $('#ba'), range = $<HTMLInputElement>('#baRange');
  if (ba && range) {
    const setPos = (v: number | string) => ba.style.setProperty('--pos', `${v}%`);
    range.addEventListener('input', () => setPos(range.value));
    let hinted = false;
    new IntersectionObserver(([en]) => {
      if (!en.isIntersecting || hinted || reduce) return;
      hinted = true;
      const kf = [50, 30, 70, 50], t0 = performance.now(), seg = 700;
      const f = (t: number) => {
        const k = Math.min(kf.length - 1.0001, (t - t0) / seg), j = Math.floor(k), p = k - j, e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const v = kf[j] + (kf[j + 1] - kf[j]) * e; setPos(v); range.value = String(v);
        if ((t - t0) / seg < kf.length - 1) requestAnimationFrame(f); else { setPos(50); range.value = '50'; }
      };
      requestAnimationFrame(f);
    }, { threshold: 0.5 }).observe(ba);
  }

  /* ---------- module tour: auto-advances with a fill bar, pauses on hover or off screen ---------- */
  const tabs = $('#tabs'), slides = $('#slides'), tour = $('#tour'), stage = $('.tour-stage');
  if (tabs && slides && tour && stage) {
    const tabEls = $$('.tab', tabs), slideEls = $$('.slide', slides), phs = $$<HTMLImageElement>('.ph', stage);
    let cur = 0, timer = 0, inView = false, hovering = false;
    const DUR = 7000;
    tabs.style.setProperty('--dur', `${DUR}ms`);
    const setCap = (k: string) => { const s = SCREENS[k]; $('#capT')!.textContent = s.t; $('#capD')!.textContent = s.d; $('#capTags')!.innerHTML = s.tags.map((t) => `<span>${t}</span>`).join(''); };
    const schedule = () => { clearTimeout(timer); if (!reduce && inView && !hovering) timer = window.setTimeout(() => go(cur + 1), DUR); };
    const go = (i: number, focus = false) => {
      cur = (i + TOUR.length) % TOUR.length;
      tabEls.forEach((t, j) => { t.setAttribute('aria-selected', String(j === cur)); t.tabIndex = j === cur ? 0 : -1; const b = t.querySelector<HTMLElement>('.bar i')!; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; });
      slideEls.forEach((s, j) => s.classList.toggle('on', j === cur));
      const t = tabEls[cur];
      tabs.scrollTo({ left: t.offsetLeft - tabs.clientWidth / 2 + t.clientWidth / 2, behavior: reduce ? 'auto' : 'smooth' });
      if (focus) t.focus();
      phs.forEach((p, j) => p.classList.toggle('on', j === cur % phs.length));
      setCap(TOUR[cur]); schedule();
    };
    startWhenVisible(stage, () => phs.forEach((p) => { p.src = p.dataset.src!; }), '800px 0px');
    tabs.addEventListener('click', (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>('.tab'); if (t) go(tabEls.indexOf(t)); });
    tabs.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1, true); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1, true); } });
    $('#prev')!.addEventListener('click', () => go(cur - 1));
    $('#next')!.addEventListener('click', () => go(cur + 1));
    [stage, tabs].forEach((el) => {
      el.addEventListener('mouseenter', () => { hovering = true; tour.classList.add('paused'); clearTimeout(timer); });
      el.addEventListener('mouseleave', () => { hovering = false; tour.classList.remove('paused'); go(cur); });
    });
    let sx: number | null = null;
    slides.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    slides.addEventListener('touchend', (e) => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1)); sx = null; });
    new IntersectionObserver(([en]) => { inView = en.isIntersecting; tour.classList.toggle('paused', !inView); if (inView) go(cur); else clearTimeout(timer); }, { threshold: 0.35 }).observe(stage);
    setCap(TOUR[0]);
  }
});
