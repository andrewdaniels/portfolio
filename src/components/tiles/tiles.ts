/**
 * Shared runtime for the animated project tiles (YWAM Base planning, ChurchCalls schedule,
 * Coffee Notes flow). Each tile is drawn on a fixed-size stage that's scaled to cover its box,
 * and its story only plays while it's on screen.
 */
export const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Scale every `.atile` stage to cover its box. `data-zoom` (> 1) crops in further around
 * the focus point `data-fx`/`data-fy` (fractions of the stage), so small cards stay legible.
 */
const fit = (el: HTMLElement) => {
  const st = el.querySelector<HTMLElement>('.atile-stage');
  if (!st) return;
  const w = +el.dataset.w!, h = +el.dataset.h!, cw = el.clientWidth, ch = el.clientHeight;
  const zoom = +(el.dataset.zoom || 1), fx = +(el.dataset.fx || 0.5), fy = +(el.dataset.fy || 0.5);
  // zoom only helps small boxes: stop cropping once the UI is drawn at ~72% of its size
  const cover = Math.max(cw / w, ch / h);
  // data-fit="contain": the whole stage fits inside the box, centered, with a little room around it
  // data-fit="width": the stage spans the box's full width (its own margins give the padding)
  const byWidth = el.dataset.fit === 'width';
  const s = byWidth ? cw / w : Math.max(cover, Math.min(cover * zoom, 0.72));
  const tx = byWidth ? 0 : Math.min(0, Math.max(cw - w * s, cw / 2 - fx * w * s));
  let ty = byWidth ? (ch - h * s) / 2 : Math.min(0, Math.max(ch - h * s, ch / 2 - fy * h * s));
  // optionally pin an element (e.g. a phone screen) a fixed number of pixels below the top
  const anchor = el.dataset.anchor ? st.querySelector<HTMLElement>(el.dataset.anchor) : null;
  if (anchor) {
    let top = 0;
    for (let n: HTMLElement | null = anchor; n && n !== st; n = n.offsetParent as HTMLElement | null) top += n.offsetTop;
    ty = +(el.dataset.anchorTop || 0) - top * s;
  }
  st.style.setProperty('--s', String(s));
  st.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
};
const ro = new ResizeObserver((es) => es.forEach((e) => fit(e.target as HTMLElement)));

/**
 * Register a looping story for every tile of `kind`. `step(el, alive)` runs one pass;
 * it's re-run while the tile is visible and paused (between passes) when it isn't.
 */
export function tiles(kind: string, step: (el: HTMLElement, alive: () => boolean) => Promise<void>, still?: (el: HTMLElement) => void) {
  document.querySelectorAll<HTMLElement>(`.atile[data-kind="${kind}"]`).forEach((el) => {
    if (el.dataset.ready) return;
    el.dataset.ready = '1';
    fit(el); ro.observe(el);
    if (reduce) { still?.(el); return; }
    let visible = false, running = false;
    const run = async () => {
      if (running) return;
      running = true;
      while (visible) await step(el, () => visible);
      running = false;
    };
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) run(); }, { threshold: 0.15 }).observe(el);
  });
}

/** Move the fake cursor to an element inside the stage, in stage pixels. */
export function pointAt(el: HTMLElement, target: Element, dx = 0.5, dy = 0.5) {
  const cur = el.querySelector<HTMLElement>('.atile-cursor');
  const st = el.querySelector<HTMLElement>('.atile-stage');
  if (!cur || !st) return;
  const s = +getComputedStyle(st).getPropertyValue('--s') || 1;
  const a = st.getBoundingClientRect(), b = target.getBoundingClientRect();
  cur.style.translate = `${(b.left - a.left + b.width * dx) / s}px ${(b.top - a.top + b.height * dy) / s}px`;
}
