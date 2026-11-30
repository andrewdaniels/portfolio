/**
 * Motion for the ChurchCalls.ai case study, ported from churchcalls.ai.
 * Most of it is CSS (the typed headline, the ringing call, the dashboard filling in);
 * this drives the call-status ticker, scales the dashboard to fit, and plays the
 * feature tiles as they scroll in (or on hover with a mouse).
 */
import { onPortsReady } from '../shared';

onPortsReady('churchcalls', (roots) => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hover = matchMedia('(hover: hover)').matches;
  const $$ = <T extends Element = HTMLElement>(s: string) => roots.flatMap((r) => [...r.querySelectorAll<T>(s)]);

  /* ---------- call-status ticker: ringing → answered → live timer → weekly stats ---------- */
  $$('[data-ticker]').forEach((r) => {
    const chips = [...r.querySelectorAll<HTMLElement>('.chip')];
    const timer = r.querySelector<HTMLElement>('[data-ticker-timer]');
    let i = 0, secs = 12, tick = 0;
    const show = (n: number) => {
      chips.forEach((c, j) => { c.classList.toggle('on', j === n); c.classList.toggle('out', j === (n - 1 + chips.length) % chips.length); });
      clearInterval(tick);
      if (timer && chips[n].contains(timer)) {
        secs = 12; timer.textContent = '0:12';
        tick = window.setInterval(() => { secs += 1; timer.textContent = `0:${String(secs).padStart(2, '0')}`; }, 1000);
      }
    };
    if (reduce) show(3);
    else setInterval(() => { if (!document.hidden) { i = (i + 1) % chips.length; show(i); } }, 3000);
  });

  /* ---------- the dashboard is drawn at 1280px and scaled to fit ---------- */
  const scale = () => $$('[data-scale-root]').forEach((e) => { const v = e.querySelector<HTMLElement>('.viewport'); if (v) e.style.setProperty('--s', String(v.clientWidth / 1280)); });
  scale();
  $$('[data-scale-root]').forEach((e) => new ResizeObserver(scale).observe(e));

  /* ---------- feature tiles step through their little stories ---------- */
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const timers = new WeakMap<HTMLElement, number>();
  type Seq = { steps: [string, number][]; start?: (e: HTMLElement) => void; stop?: (e: HTMLElement) => void };
  const SEQ: Record<string, Seq> = {
    summary: { steps: [['0', 0], ['1', 1500], ['2', 1700]] },
    transfer: { steps: [['0', 0], ['1', 900], ['2', 2000]] },
    sms: {
      steps: [['0', 0], ['1', 700], ['2', 1900]],
      start(e) { const t = e.querySelector<HTMLElement>('[data-timer]'); if (!t) return; let s = 58; t.textContent = fmt(s); clearInterval(timers.get(e)); timers.set(e, window.setInterval(() => { s += 1; t.textContent = fmt(s); }, 1000)); },
      stop(e) { clearInterval(timers.get(e)); const t = e.querySelector<HTMLElement>('[data-timer]'); if (t) t.textContent = '1:24'; },
    },
    bars: { steps: [['0', 0], ['1', 60]] },
    sched: { steps: [['0', 0], ['1', 250], ['2', 1700]] },
    priority: { steps: [['0', 0], ['1', 900]] },
  };
  const pending = new WeakMap<HTMLElement, number[]>();
  const play = (e: HTMLElement) => {
    const s = SEQ[e.dataset.seq ?? '']; if (!s || reduce) return;
    (pending.get(e) ?? []).forEach(clearTimeout);
    s.start?.(e);
    pending.set(e, s.steps.map(([step, at]) => window.setTimeout(() => { e.dataset.step = step; }, at)));
  };
  const stop = (e: HTMLElement) => { (pending.get(e) ?? []).forEach(clearTimeout); SEQ[e.dataset.seq ?? '']?.stop?.(e); delete e.dataset.step; };
  const tiles = $$('[data-bento] .tile');
  if (hover) tiles.forEach((e) => {
    e.addEventListener('mouseenter', () => play(e));
    e.addEventListener('mouseleave', () => setTimeout(() => { if (!e.matches(':hover')) stop(e); }, 1200));
  });
  if (!reduce) {
    const io = new IntersectionObserver((es) => {
      let n = 0;
      es.forEach((en) => {
        if (!en.isIntersecting) return;
        const t = en.target as HTMLElement;
        t.style.transitionDelay = `${n++ * 90}ms`;
        t.classList.remove('pre');
        if (!hover) setTimeout(() => play(t), 500);
        io.unobserve(t);
      });
    }, { threshold: 0.25 });
    tiles.forEach((t) => { t.classList.add('pre'); io.observe(t); });
  }

  /* ---------- in-page links from the original site ---------- */
  $$('[data-href]').forEach((a) => a.removeAttribute('data-href'));
});
