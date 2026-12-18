// Project timeline (Gantt) shared by the dashboard's client page (editable) and the client portal (read only).
//
//   gantt({ phases, events(), editable, onChange(phases), onOpen(phase), onOpenEvent(event) }) -> { el, update(phases) }
//
// Meetings and updates sit in a row above the phases: a small date tile and the title, its left edge on the day.
//
// Editable: drag a bar to move it, drag its ends to change its length, click a bar to open it, and click an
// empty day in the bottom row to draw a new phase there.
import { h } from '/sign/esign.js';

const DAY = 864e5;
const parse = (s) => Date.parse(s + 'T00:00:00Z');
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const add = (s, n) => iso(parse(s) + n * DAY);
const today = () => { const d = new Date(); return iso(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); };
const fmt = (s, o) => new Date(parse(s)).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const PAD = 20; // room at both ends of the chart
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
/** upcoming | current | completed | overdue */
export const stateOf = (p, t = today()) => p.status === 'done' ? 'completed' : p.end < t ? 'overdue' : p.status === 'active' || (p.start <= t && p.end >= t) ? 'current' : 'upcoming';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function metaOf(p, st, t) {
  if (st === 'completed') return 'Done';
  if (st === 'overdue') return `${plural(daysBetween(p.end, t), 'day')} over`;
  if (st === 'current') return `${plural(Math.max(0, daysBetween(t, p.end)) + 1, 'day')} left`;
  return plural(daysBetween(p.start, p.end) + 1, 'day');
}
const CAL = 'M21 10H3m13-8v4M8 2v4m-.2 16h8.4c1.68 0 2.52 0 3.162-.327a3 3 0 0 0 1.311-1.311C21 19.72 21 18.88 21 17.2V8.8c0-1.68 0-2.52-.327-3.162a3 3 0 0 0-1.311-1.311C18.72 4 17.88 4 16.2 4H7.8c-1.68 0-2.52 0-3.162.327a3 3 0 0 0-1.311 1.311C3 6.28 3 7.12 3 8.8v8.4c0 1.68 0 2.52.327 3.162a3 3 0 0 0 1.311 1.311C5.28 22 6.12 22 7.8 22Z';
function calIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 12, height: 12, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', CAL); svg.append(path);
  return svg;
}
const newId = () => Math.random().toString(16).slice(2, 11).padEnd(9, '0') + Date.now().toString(16).slice(-9);

export function gantt({ phases = [], events = () => [], editable = false, onChange = () => {}, onOpen = () => {}, onOpenEvent = () => {} }) {
  // Phase bars: tinted by state (upcoming, current, completed, overdue), with handles at both ends.
  let list = phases; // the caller's array: edits here and in the phase panel stay in step
  const el = h('div', { class: `gantt${editable ? ' editable' : ''}` });
  const scroller = h('div', { class: 'g-scroll' });
  const empty = h('p', { class: 'g-empty muted' });
  el.append(scroller, empty);

  const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  let from, days, colW;
  function range() {
    const t = today();
    const evDays = events().map((e) => e.date).filter(Boolean);
    const starts = [...list.map((p) => p.start), ...evDays], ends = [...list.map((p) => p.end), ...evDays];
    const lo = starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : t;
    const hi = ends.length ? ends.reduce((a, b) => (a > b ? a : b)) : add(t, 28);
    // Start on the Monday before the first phase, leave room after the last one.
    let s = add(lo < t && !starts.length ? t : lo, -3);
    while (new Date(parse(s)).getUTCDay() !== 1) s = add(s, -1);
    from = s;
    days = Math.max(28, Math.round((parse(hi) - parse(from)) / DAY) + 10);
    const w = (scroller.clientWidth || el.clientWidth || 800) - PAD * 2;
    colW = Math.max(12, Math.floor((w - 1) / days));
  }
  const x = (s) => Math.round((parse(s) - parse(from)) / DAY) * colW + PAD;
  const dayAt = (px) => add(from, Math.max(0, Math.min(days - 1, Math.floor((px - PAD) / colW))));

  function draw() {
    range();
    const width = days * colW + PAD * 2, t = today();
    // Header: the month where it starts, then a number for every day. Mondays are larger.
    // When columns are too narrow for every number, only Mondays and today keep theirs.
    const head = h('div', { class: `g-head${colW < 20 ? ' dense' : ''}`, style: `width:${width}px` });
    const dayEls = [];
    for (let i = 0; i < days; i++) {
      const d = add(from, i), dt = new Date(parse(d)), left = PAD + i * colW;
      if (i === 0 || dt.getUTCDate() === 1) head.append(h('span', { class: 'g-month', style: `left:${left}px` }, fmt(d, { month: 'short' })));
      const num = h('span', { class: `g-day${dt.getUTCDay() === 1 ? ' wk' : ''}${d === t ? ' now' : ''}`, style: `left:${left}px;width:${colW}px` },
        h('span', { class: 'g-dn' }, String(dt.getUTCDate())), h('span', { class: 'g-dl' }, WD[dt.getUTCDay()]));
      dayEls.push(num); head.append(num);
    }
    const firstMon = (8 - new Date(parse(from)).getUTCDay()) % 7;
    const grid = h('div', { class: 'g-grid', style: `width:${width}px;background-size:${colW * 7}px 100%, ${colW}px 100%;background-position:${PAD + firstMon * colW}px 0, ${PAD}px 0` });
    // Hovering a day tints its column and names it in a tooltip under the header.
    const hover = h('div', { class: 'g-hover', hidden: true, style: `width:${colW}px` });
    const tipDay = h('span', { class: 'g-tip-day' }), tipDate = h('strong', {});
    const tip = h('div', { class: 'g-tip', hidden: true, role: 'tooltip' }, tipDay, tipDate);
    let hoverI = -1;
    const showDay = (i) => {
      if (i === hoverI) return;
      if (dayEls[hoverI]) dayEls[hoverI].classList.remove('hover');
      hoverI = i;
      if (i < 0) { hover.hidden = tip.hidden = true; return; }
      const d = add(from, i), cx = PAD + i * colW;
      dayEls[i].classList.add('hover');
      hover.hidden = tip.hidden = false;
      hover.style.left = `${cx}px`;
      tip.style.left = `${cx + colW / 2}px`;
      tipDay.textContent = fmt(d, { weekday: 'short' });
      tipDate.textContent = fmt(d, { month: 'long', day: 'numeric' });
    };
    const rows = h('div', { class: 'g-rows', style: `width:${width}px` });
    // Meetings row: chips laid out in lanes so close dates don't overlap.
    const evs = events().filter((e) => e.date).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    if (evs.length) {
      const lanes = [];
      const chips = evs.map((e) => {
        const left = x(e.date), width = Math.min(168, 52 + (e.title || 'Untitled').length * 6.6);
        let lane = lanes.findIndex((end) => end <= left);
        if (lane < 0) { lane = lanes.length; lanes.push(0); }
        lanes[lane] = left + width + 6;
        const dt = new Date(parse(e.date));
        const chip = h('button', { type: 'button', class: `g-ev${e.date < t ? ' past' : ''}`, style: `left:${left}px;top:${lane * 42}px`,
          'aria-label': `${e.title}, ${fmt(e.date, { weekday: 'long', month: 'long', day: 'numeric' })}` },
          h('span', { class: 'g-ev-date' }, h('span', {}, fmt(e.date, { month: 'short' })), h('strong', {}, String(dt.getUTCDate()))),
          h('span', { class: 'g-ev-title' }, e.title || 'Untitled'));
        chip.onclick = () => onOpenEvent(e);
        return chip;
      });
      rows.append(h('div', { class: 'g-row g-evs', style: `height:${lanes.length * 42}px` }, chips));
    }
    const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    for (const p of sorted) {
      const w = Math.max(colW, x(add(p.end, 1)) - x(p.start));
      const st = stateOf(p, t);
      const bar = h('button', { type: 'button', class: `g-bar st-${st}${w < 150 ? ' tight' : ''}`, style: `left:${x(p.start)}px;width:${w}px`,
        title: `${p.name}: ${fmt(p.start, { month: 'short', day: 'numeric' })} – ${fmt(p.end, { month: 'short', day: 'numeric' })}` },
        h('i', { class: 'g-grip l', 'aria-hidden': 'true' }),
        h('span', { class: 'g-text' },
          st === 'current' ? h('span', { class: 'g-eyebrow' }, 'Current') : null,
          h('span', { class: 'g-label' }, p.name)),
        h('span', { class: 'g-meta' }, calIcon(), metaOf(p, st, t)),
        h('i', { class: 'g-grip r', 'aria-hidden': 'true' }));
      if (editable) bar.addEventListener('pointerdown', (e) => drag(e, p, bar));
      else bar.onclick = () => onOpen(p);
      rows.append(h('div', { class: `g-row${st === 'current' ? ' tall' : ''}` }, bar));
    }
    if (editable) {
      const ghost = h('span', { class: 'g-ghost', 'aria-hidden': 'true' });
      const addRow = h('div', { class: 'g-row g-add', title: 'Click a day to add a phase' }, ghost);
      addRow.addEventListener('pointermove', (e) => { const d = dayAt(e.clientX - addRow.getBoundingClientRect().left); ghost.style.left = `${x(d)}px`; ghost.style.width = `${colW * 5}px`; });
      addRow.addEventListener('click', (e) => {
        const start = dayAt(e.clientX - addRow.getBoundingClientRect().left);
        const p = { id: newId(), name: 'New phase', start, end: add(start, 4), status: 'planned', summary: '', links: [] };
        list.push(p); draw(); onChange(list); onOpen(p);
      });
      rows.append(addRow);
    }
    const now = parse(t) >= parse(from) && parse(t) < parse(from) + days * DAY
      ? h('div', { class: 'g-today', style: `left:${x(t) + Math.round(colW / 2)}px`, title: 'Today' }, h('span', {}, 'Today')) : null;
    const canvas = h('div', { class: 'g-canvas', style: `width:${width}px` }, head, grid, hover, rows, now, tip);
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const px = e.clientX - canvas.getBoundingClientRect().left;
      showDay(px < PAD || px >= PAD + days * colW ? -1 : Math.floor((px - PAD) / colW));
    });
    canvas.addEventListener('pointerleave', () => showDay(-1));
    scroller.replaceChildren(canvas);
    // On narrow screens the chart scrolls sideways: start with today in view.
    if (now && !el._scrolled) { el._scrolled = true; requestAnimationFrame(() => { scroller.scrollLeft = Math.max(0, x(t) - scroller.clientWidth / 3); }); }
    empty.textContent = list.length ? '' : editable ? 'No phases yet. Click a day in the timeline to add one, or import them from a proposal.' : 'The timeline will appear here once the project is scheduled.';
    empty.hidden = !!list.length || !!events().length;
  }

  // Move (body) or resize (ends), snapped to days. A press without movement opens the phase.
  function drag(e, p, bar) {
    if (e.button) return;
    e.preventDefault();
    const mode = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'move';
    if (e.target.closest('.g-grip')) e.stopPropagation();
    const x0 = e.clientX, s0 = p.start, e0 = p.end;
    let moved = false;
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('dragging');
    const move = (ev) => {
      const n = Math.round((ev.clientX - x0) / colW);
      if (n) moved = true;
      if (mode === 'move') { p.start = add(s0, n); p.end = add(e0, n); }
      else if (mode === 'l') p.start = add(s0, n) > e0 ? e0 : add(s0, n);
      else p.end = add(e0, n) < s0 ? s0 : add(e0, n);
      bar.style.left = `${x(p.start)}px`;
      bar.style.width = `${Math.max(colW, x(add(p.end, 1)) - x(p.start))}px`;
      bar.classList.toggle('tight', bar.offsetWidth < 150);
    };
    const up = () => {
      bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up);
      bar.classList.remove('dragging');
      if (moved) { draw(); onChange(list); } else onOpen(p);
    };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  }

  new ResizeObserver(() => { const w = scroller.clientWidth; if (w && Math.abs(w - (el._w || 0)) > 4) { el._w = w; draw(); } }).observe(scroller);
  draw();
  return { el, update(next) { if (next) list = next; draw(); }, get phases() { return list; } };
}

export const shortRange = (p) => p.start === p.end ? fmt(p.start, { month: 'short', day: 'numeric' })
  : `${fmt(p.start, { month: 'short', day: 'numeric' })} – ${fmt(p.end, { month: 'short', day: 'numeric' })}`;
export const longDate = (s) => fmt(s, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export { today, iso, add };
