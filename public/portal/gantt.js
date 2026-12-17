// Project timeline (Gantt) shared by the dashboard's client page (editable) and the client portal (read only).
//
//   gantt({ phases, editable, onChange(phases), onOpen(phase) }) -> { el, update(phases) }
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
const newId = () => Math.random().toString(16).slice(2, 11).padEnd(9, '0') + Date.now().toString(16).slice(-9);

export function gantt({ phases = [], editable = false, onChange = () => {}, onOpen = () => {} }) {
  let list = phases; // the caller's array: edits here and in the phase panel stay in step
  const el = h('div', { class: `gantt${editable ? ' editable' : ''}` });
  const scroller = h('div', { class: 'g-scroll' });
  const empty = h('p', { class: 'g-empty muted' });
  el.append(scroller, empty);

  let from, days, colW;
  function range() {
    const t = today();
    const starts = list.map((p) => p.start), ends = list.map((p) => p.end);
    const lo = starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : t;
    const hi = ends.length ? ends.reduce((a, b) => (a > b ? a : b)) : add(t, 28);
    // Start on the Monday before the first phase, leave room after the last one.
    let s = add(lo < t && !list.length ? t : lo, -3);
    while (new Date(parse(s)).getUTCDay() !== 1) s = add(s, -1);
    from = s;
    days = Math.max(28, Math.round((parse(hi) - parse(from)) / DAY) + 10);
    const w = scroller.clientWidth || el.clientWidth || 800;
    colW = Math.max(editable ? 22 : 16, Math.floor((w - 1) / days));
  }
  const x = (s) => Math.round((parse(s) - parse(from)) / DAY) * colW;
  const dayAt = (px) => add(from, Math.max(0, Math.min(days - 1, Math.floor(px / colW))));

  function draw() {
    range();
    const width = days * colW, t = today();
    const head = h('div', { class: 'g-head', style: `width:${width}px` });
    for (let i = 0; i < days; i++) {
      const d = add(from, i), dt = new Date(parse(d));
      if (dt.getUTCDay() === 1 || i === 0) head.append(h('span', { class: 'g-week', style: `left:${i * colW}px` },
        dt.getUTCDate() <= 7 || i === 0 ? fmt(d, { month: 'short', day: 'numeric' }) : fmt(d, { day: 'numeric' })));
    }
    const grid = h('div', { class: 'g-grid', style: `width:${width}px;background-size:${colW * 7}px 100%;background-position:${0}px 0` });
    const rows = h('div', { class: 'g-rows', style: `width:${width}px` });
    const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    for (const p of sorted) {
      const w = x(add(p.end, 1)) - x(p.start);
      const bar = h('button', { type: 'button', class: `g-bar s-${p.status || 'planned'}`, style: `left:${x(p.start)}px;width:${Math.max(colW, w)}px`,
        title: `${p.name}: ${fmt(p.start, { month: 'short', day: 'numeric' })} – ${fmt(p.end, { month: 'short', day: 'numeric' })}` },
        editable ? h('i', { class: 'g-grip l', 'aria-hidden': 'true' }) : null,
        h('span', { class: 'g-label' }, p.name),
        editable ? h('i', { class: 'g-grip r', 'aria-hidden': 'true' }) : null);
      if (editable) bar.addEventListener('pointerdown', (e) => drag(e, p, bar));
      else bar.onclick = () => onOpen(p);
      rows.append(h('div', { class: 'g-row' }, bar));
    }
    if (editable) {
      const ghost = h('span', { class: 'g-ghost', 'aria-hidden': 'true' });
      const addRow = h('div', { class: 'g-row g-add', title: 'Click a day to add a phase' }, ghost, h('span', { class: 'g-add-hint' }, 'Click a day to add a phase'));
      addRow.addEventListener('pointermove', (e) => { const d = dayAt(e.clientX - addRow.getBoundingClientRect().left); ghost.style.left = `${x(d)}px`; ghost.style.width = `${colW * 5}px`; });
      addRow.addEventListener('click', (e) => {
        const start = dayAt(e.clientX - addRow.getBoundingClientRect().left);
        const p = { id: newId(), name: 'New phase', start, end: add(start, 4), status: 'planned', summary: '', links: [] };
        list.push(p); draw(); onChange(list); onOpen(p);
      });
      rows.append(addRow);
    }
    const now = parse(t) >= parse(from) && parse(t) < parse(from) + days * DAY
      ? h('div', { class: 'g-today', style: `left:${x(t) + colW / 2}px`, title: 'Today' }, h('span', {}, 'Today')) : null;
    scroller.replaceChildren(h('div', { class: 'g-canvas', style: `width:${width}px` }, head, grid, rows, now));
    empty.textContent = list.length ? '' : editable ? 'No phases yet. Click a day in the timeline to add one, or import them from a proposal.' : 'The timeline will appear here once the project is scheduled.';
    empty.hidden = !!list.length;
  }

  // Move (body) or resize (ends), snapped to days. A press without movement opens the phase.
  function drag(e, p, bar) {
    if (e.button) return;
    e.preventDefault();
    const mode = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'move';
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
