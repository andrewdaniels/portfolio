// A small rich text editor (bold, italic, heading, lists, links) for phase summaries and meeting notes.
// The server keeps only a short allow-list of tags, so pasted styling is dropped on save.
import { h } from '/sign/esign.js';

export function richText({ html = '', placeholder = '', onInput = () => {} }) {
  const area = h('div', { class: 'rt-area', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'data-placeholder': placeholder });
  area.innerHTML = html || '';
  const cmd = (name, value) => { area.focus(); document.execCommand(name, false, value); onInput(area.innerHTML); };
  const btn = (label, title, fn) => h('button', { type: 'button', class: 'rt-btn', title, 'aria-label': title, onmousedown: (e) => e.preventDefault(), onclick: fn }, label);
  const bar = h('div', { class: 'rt-bar' },
    btn(h('b', {}, 'B'), 'Bold', () => cmd('bold')),
    btn(h('i', {}, 'I'), 'Italic', () => cmd('italic')),
    btn('H', 'Heading', () => cmd('formatBlock', document.queryCommandValue('formatBlock') === 'h3' ? 'p' : 'h3')),
    btn('•', 'Bulleted list', () => cmd('insertUnorderedList')),
    btn('1.', 'Numbered list', () => cmd('insertOrderedList')),
    btn('Link', 'Add a link', () => {
      const sel = getSelection();
      const url = window.prompt('Link address (https://…)');
      if (!url) return;
      const href = /^(https?:\/\/|mailto:|\/)/i.test(url) ? url : `https://${url}`;
      if (sel && !sel.isCollapsed) cmd('createLink', href);
      else cmd('insertHTML', `<a href="${href.replace(/"/g, '&quot;')}">${href.replace(/</g, '&lt;')}</a>&nbsp;`);
    }));
  area.addEventListener('input', () => onInput(area.innerHTML));
  // Paste as plain text with line breaks, so styles from other apps don't come along.
  area.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text/plain');
    if (text == null) return;
    e.preventDefault();
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = esc(text).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')}</p>`).join('');
    document.execCommand('insertHTML', false, html);
    onInput(area.innerHTML);
  });
  area.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && (e.metaKey || e.ctrlKey)) window.open(a.href, '_blank', 'noopener'); });
  return h('div', { class: 'rt' }, bar, area);
}

/** Read-only rich text (already cleaned by the server). */
export function richView(html) {
  const el = h('div', { class: 'rt-view' });
  el.innerHTML = html || '';
  el.querySelectorAll('a').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
  return el;
}
