/**
 * Helpers for "ports": live, animated pieces of Andrew's product sites rebuilt inside
 * case studies. Each port renders into a shadow root (Port.astro) so its CSS can't
 * collide with the portfolio's, and it follows the portfolio's light/dark theme.
 */
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Keep every port host's data-theme in step with the page. */
const syncTheme = () => {
  const t = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  document.querySelectorAll<HTMLElement>('[data-port]').forEach((h) => { h.dataset.theme = t; });
};
syncTheme();
new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/** Run `fn` with the shadow roots of every host for this port. */
export function onPortsReady(name: string, fn: (roots: ShadowRoot[]) => void) {
  const hosts = [...document.querySelectorAll<HTMLElement>(`[data-port="${name}"]`)];
  // older browsers without declarative shadow DOM: attach the template by hand
  hosts.forEach((h) => {
    if (h.shadowRoot) return;
    const tpl = h.querySelector<HTMLTemplateElement>('template[shadowrootmode]');
    if (!tpl) return;
    h.attachShadow({ mode: 'open' }).appendChild(tpl.content);
    tpl.remove();
  });
  const roots = hosts.map((h) => h.shadowRoot).filter(Boolean) as ShadowRoot[];
  if (roots.length) fn(roots);
}

/** Call `fn` once, when `el` comes within `margin` of the viewport. */
export function startWhenVisible(el: Element, fn: () => void, margin = '0px') {
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: margin });
  io.observe(el);
}
