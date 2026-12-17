// A small date picker: month grid (Mo to Su), today ringed, the selection filled,
// and a footer with the chosen date, Today, Cancel and Apply. Value is YYYY-MM-DD or ''.
import { h } from '/sign/esign.js';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(`${s}T12:00:00`) : null);
const label = (s) => (parse(s) ? parse(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

// Open upward when there's no room below but there is above.
// Open the popover below its button, or above when there is no room. Inside a
// container that clips (a scrolling table, a card), it floats over the page
// with fixed positioning so the whole calendar stays visible.
function clipped(el) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible') return true;
  }
  return false;
}
function flip(pop) {
  pop.classList.remove('up', 'float');
  pop.style.left = pop.style.top = '';
  const anchor = pop.parentElement.getBoundingClientRect();
  if (!matchMedia('(max-width: 760px)').matches && !pop.closest('dialog') && clipped(pop.parentElement)) {
    pop.classList.add('float');
    const r = pop.getBoundingClientRect();
    const below = anchor.bottom + 8, above = anchor.top - 8 - r.height;
    const top = below + r.height > innerHeight - 8 && above > 8 ? above : Math.max(8, Math.min(below, innerHeight - 8 - r.height));
    pop.style.top = `${top}px`;
    pop.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - 8 - r.width))}px`;
    return;
  }
  const r = pop.getBoundingClientRect();
  if (r.bottom > innerHeight - 8 && r.height + 16 < anchor.top) pop.classList.add('up');
}

export function datePicker(value = '', { placeholder = 'Pick a date' } = {}) {
  let current = value || '', draft = current;
  let view = parse(current) || new Date();
  const text = h('span', {});
  const btn = h('button', { type: 'button', class: 'dp-btn', 'aria-haspopup': 'dialog' });
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 10H3m13-8v4M8 2v4m-.2 16h8.4c1.68 0 2.52 0 3.162-.327a3 3 0 0 0 1.311-1.311C21 19.72 21 18.88 21 17.2V8.8c0-1.68 0-2.52-.327-3.162a3 3 0 0 0-1.311-1.311C18.72 4 17.88 4 16.2 4H7.8c-1.68 0-2.52 0-3.162.327a3 3 0 0 0-1.311 1.311C3 6.28 3 7.12 3 8.8v8.4c0 1.68 0 2.52.327 3.162a3 3 0 0 0 1.311 1.311C5.28 22 6.12 22 7.8 22Z"/></svg>';
  btn.append(text);
  const pop = h('div', { class: 'dp-pop', role: 'dialog', 'aria-label': 'Choose a date', hidden: true });
  const wrap = h('div', { class: 'dp' }, btn, pop);
  const showText = () => { text.textContent = label(current) || placeholder; btn.classList.toggle('empty', !current); };

  function render() {
    const y = view.getFullYear(), m = view.getMonth();
    const first = new Date(y, m, 1);
    const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7)); // back to Monday
    const todayIso = iso(new Date());
    const days = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const k = iso(d);
      days.push(h('button', { type: 'button', class: `dp-day${d.getMonth() !== m ? ' out' : ''}${k === todayIso ? ' today' : ''}${k === draft ? ' on' : ''}`,
        'aria-pressed': String(k === draft), 'aria-label': d.toDateString(), onclick: () => { draft = k; render(); } }, String(d.getDate())));
    }
    const nav = (delta) => () => { view = new Date(y, m + delta, 1); render(); };
    pop.replaceChildren(
      h('div', { class: 'dp-head' },
        h('button', { type: 'button', class: 'dp-nav', 'aria-label': 'Previous month', onclick: nav(-1) }, '‹'),
        h('strong', {}, first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })),
        h('button', { type: 'button', class: 'dp-nav', 'aria-label': 'Next month', onclick: nav(1) }, '›')),
      h('div', { class: 'dp-grid dp-wk' }, ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => h('span', {}, d))),
      h('div', { class: 'dp-grid' }, days),
      h('div', { class: 'dp-foot' },
        h('span', { class: 'dp-sel' }, label(draft) || 'No date'),
        h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { draft = iso(new Date()); view = new Date(); render(); } }, 'Today'),
        h('span', { class: 'dp-spacer' }),
        draft ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { draft = ''; render(); } }, 'Clear') : null,
        h('button', { type: 'button', class: 'btn ghost sm', onclick: close }, 'Cancel'),
        h('button', { type: 'button', class: 'btn sm', onclick: () => { current = draft; showText(); close(); } }, 'Apply')));
  }
  function open() { draft = current; view = parse(current) || new Date(); render(); pop.hidden = false; flip(pop); btn.setAttribute('aria-expanded', 'true'); setTimeout(() => document.addEventListener('pointerdown', outside), 0); addEventListener('scroll', moved, true); addEventListener('resize', moved); }
  function close() { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', outside); removeEventListener('scroll', moved, true); removeEventListener('resize', moved); }
  const moved = (e) => { if (!pop.hidden && pop.classList.contains('float') && !pop.contains(e.target)) flip(pop); };
  const outside = (e) => { if (!wrap.contains(e.target)) close(); };
  btn.addEventListener('click', () => (pop.hidden ? open() : close()));
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { e.preventDefault(); e.stopPropagation(); close(); btn.focus(); } });
  showText();
  return { el: wrap, get value() { return current; }, set value(v) { current = v || ''; showText(); } };
}

// The matching time picker: same pill button, with a list of times every 15 minutes.
// Value is HH:MM (24 hour) or ''.
const timeLabel = (t) => {
  if (!/^\d{2}:\d{2}$/.test(t || '')) return '';
  const [hh, mm] = t.split(':').map(Number);
  return `${(hh % 12) || 12}:${pad(mm)} ${hh < 12 ? 'AM' : 'PM'}`;
};

export function timePicker(value = '', { placeholder = 'Pick a time', step = 15 } = {}) {
  let current = value || '';
  const text = h('span', {});
  const btn = h('button', { type: 'button', class: 'dp-btn', 'aria-haspopup': 'listbox' });
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 7v5l3 2"/></svg>';
  btn.append(text);
  const pop = h('div', { class: 'dp-pop tp-pop', role: 'dialog', 'aria-label': 'Choose a time', hidden: true });
  const wrap = h('div', { class: 'dp' }, btn, pop);
  const showText = () => { text.textContent = timeLabel(current) || placeholder; btn.classList.toggle('empty', !current); };
  const slots = [];
  for (let m = 0; m < 24 * 60; m += step) slots.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);

  function render() {
    const list = h('div', { class: 'tp-list', role: 'listbox' }, slots.map((t) =>
      h('button', { type: 'button', role: 'option', class: `tp-slot${t === current ? ' on' : ''}`, 'aria-selected': String(t === current),
        onclick: () => { current = t; showText(); close(); } }, timeLabel(t))));
    pop.replaceChildren(list,
      h('div', { class: 'dp-foot' },
        h('span', { class: 'dp-sel' }, timeLabel(current) || 'No time'),
        h('span', { class: 'dp-spacer' }),
        current ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { current = ''; showText(); close(); } }, 'Clear') : null,
        h('button', { type: 'button', class: 'btn ghost sm', onclick: close }, 'Cancel')));
    // Scroll to the chosen time, or to 9 AM.
    requestAnimationFrame(() => {
      const target = list.querySelector('.tp-slot.on') || list.children[Math.round((9 * 60) / step)];
      if (target) list.scrollTop = target.offsetTop - list.clientHeight / 2 + target.clientHeight / 2;
    });
  }
  function open() { render(); pop.hidden = false; flip(pop); btn.setAttribute('aria-expanded', 'true'); setTimeout(() => document.addEventListener('pointerdown', outside), 0); addEventListener('scroll', moved, true); addEventListener('resize', moved); }
  function close() { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', outside); removeEventListener('scroll', moved, true); removeEventListener('resize', moved); }
  const moved = (e) => { if (!pop.hidden && pop.classList.contains('float') && !pop.contains(e.target)) flip(pop); };
  const outside = (e) => { if (!wrap.contains(e.target)) close(); };
  btn.addEventListener('click', () => (pop.hidden ? open() : close()));
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { e.preventDefault(); e.stopPropagation(); close(); btn.focus(); } });
  showText();
  return { el: wrap, get value() { return current; }, set value(v) { current = v || ''; showText(); } };
}
