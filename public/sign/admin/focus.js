// Focus view for a single proposal or document: the top bar becomes breadcrumbs, a status pill,
// icon actions with tooltips and one primary action on the far right. Create and the account
// menu are hidden while it's on.
import { h } from '/sign/esign.js';
import { icon } from '/sign/admin/icons.js';

const $ = (s) => document.querySelector(s);

/** Status tones: neutral (draft), info (sent, waiting), warn (needs you), ok (accepted, signed). */
export const pill = (label, tone = 'neutral') => h('span', { class: `pill t-${tone}` }, h('i', { 'aria-hidden': 'true' }), label);

/** An icon-only button (or link) with a tooltip. */
export function iconBtn({ icon: name, label, onclick, href, danger }) {
  const attrs = { class: `icon-btn${danger ? ' danger' : ''}`, 'aria-label': label, 'data-tip': label };
  const el = href ? h('a', { ...attrs, href, target: '_blank', rel: 'noopener' }) : h('button', { ...attrs, type: 'button', onclick });
  el.append(icon(name));
  return el;
}

export function setFocus({ crumb, status, actions = [], primary }) {
  document.body.classList.add('focus');
  $('#crumbs').replaceChildren(...[
    h('span', { class: 'crumb-sep', 'aria-hidden': 'true' }, icon('chevron', 18)),
    h('span', { class: 'crumb-cur', 'aria-current': 'page' }, crumb),
    status].filter(Boolean));
  const bar = $('#focusActions');
  bar.replaceChildren(...actions.filter(Boolean).map((a) => a === '|' ? h('span', { class: 'bar-sep', 'aria-hidden': 'true' }) : iconBtn(a)));
  const slot = $('#focusPrimary');
  slot.replaceChildren();
  if (primary) {
    const attrs = { class: 'btn sm primary-btn' };
    const el = primary.href ? h('a', { ...attrs, href: primary.href }) : h('button', { ...attrs, type: 'button', onclick: primary.onclick });
    el.append(h('span', {}, primary.label), icon(primary.icon, 16));
    slot.append(el);
  }
}

export function clearFocus() {
  document.body.classList.remove('focus');
  $('#crumbs').replaceChildren();
  $('#focusActions').replaceChildren();
  $('#focusPrimary').replaceChildren();
}
