// "Add from portfolio" dialog: pick case studies from the portfolio to attach to a proposal.
import { h } from '/sign/esign.js';
import { icon } from '/sign/admin/icons.js';

let cache;
export const portfolio = () => (cache ??= fetch('/sign/admin/portfolio.json').then((r) => {
  if (!r.ok) throw new Error('Could not load the portfolio.');
  return r.json();
}).catch((e) => { cache = null; throw e; }));

/** Opens the picker. add(projects) receives the chosen projects. `have` lists titles already attached. */
export function pickCaseStudies(have, add) {
  const chosen = new Set();
  const addBtn = h('button', { class: 'btn sd-send', type: 'button', disabled: true, onclick: async () => {
    const all = await portfolio();
    add(all.filter((p) => chosen.has(p.slug)));
    dlg.close();
  } }, h('span', {}, 'Add'));
  const sync = () => {
    addBtn.disabled = !chosen.size;
    addBtn.querySelector('span').textContent = chosen.size > 1 ? `Add ${chosen.size} case studies` : 'Add';
  };
  const grid = h('div', { class: 'cp-grid' }, h('p', { class: 'muted' }, 'Loading…'));
  const close = () => dlg.close();
  const dlg = h('dialog', { class: 'sd cp', 'aria-labelledby': 'cpTitle' },
    h('div', { class: 'sd-head' },
      h('div', {}, h('p', { class: 'sd-eyebrow' }, 'Selected work'), h('h2', { id: 'cpTitle' }, 'Add from portfolio')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: close }, icon('x', 18))),
    h('div', { class: 'sd-body' }, grid),
    h('div', { class: 'sd-foot' }, h('button', { class: 'btn ghost', type: 'button', onclick: close }, 'Cancel'), addBtn));
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  dlg.showModal();
  portfolio().then((all) => {
    grid.replaceChildren(...all.map((p) => {
      const added = have.includes(p.title);
      const card = h('button', { type: 'button', class: `cp-card${added ? ' added' : ''}`, 'aria-pressed': 'false', disabled: added,
        onclick: () => {
          chosen.has(p.slug) ? chosen.delete(p.slug) : chosen.add(p.slug);
          card.classList.toggle('on', chosen.has(p.slug));
          card.setAttribute('aria-pressed', String(chosen.has(p.slug)));
          sync();
        } },
        h('span', { class: 'cp-img' }, h('img', { src: p.images[0], alt: '', loading: 'lazy' }), h('span', { class: 'cp-check', 'aria-hidden': 'true' }, '✓')),
        h('strong', {}, p.title),
        h('span', {}, added ? 'Already added' : p.category));
      return card;
    }));
  }).catch((e) => grid.replaceChildren(h('div', { class: 'msg err' }, e.message)));
}
