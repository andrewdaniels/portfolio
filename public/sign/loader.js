// <pl-loader label="Loading proposal…">: the platform's loading animation. A proposal sheet draws
// itself, more pages stack in behind it, then a timeline frame appears and its Gantt bars and
// dependency lines draw out. Loops until the element is replaced. Styles live in /sign/loader.css.
const SVG = `<svg viewBox="0 0 260 150" aria-hidden="true" focusable="false">
  <g class="pl-pages">
    <rect class="pl-page p3" x="36" y="14" width="76" height="100" rx="8"/>
    <rect class="pl-page p2" x="28" y="20" width="76" height="100" rx="8"/>
    <g class="pl-sheet">
      <rect class="pl-draw pl-frame" pathLength="1" x="20" y="26" width="76" height="100" rx="8"/>
      <rect class="pl-line" style="--i:0" x="30" y="38" width="16" height="16" rx="4"/>
      <rect class="pl-line" style="--i:1" x="30" y="62" width="48" height="6" rx="3"/>
      <rect class="pl-line soft" style="--i:2" x="30" y="74" width="56" height="4" rx="2"/>
      <rect class="pl-line soft" style="--i:3" x="30" y="83" width="50" height="4" rx="2"/>
      <rect class="pl-line soft" style="--i:4" x="30" y="92" width="38" height="4" rx="2"/>
      <path class="pl-draw pl-sig" pathLength="1" d="M31 114c4-6 7-8 9-5s-3 8 0 7 6-9 9-8-1 7 3 6 5-4 8-4"/>
    </g>
  </g>
  <g class="pl-gantt">
    <rect class="pl-draw pl-frame pl-tframe" pathLength="1" x="124" y="26" width="118" height="100" rx="8"/>
    <rect class="pl-line pl-head" x="134" y="36" width="40" height="5" rx="2.5"/>
    <rect class="pl-bar" style="--i:0" x="134" y="52" width="34" height="9" rx="4.5"/>
    <rect class="pl-bar" style="--i:1" x="160" y="68" width="40" height="9" rx="4.5"/>
    <rect class="pl-bar" style="--i:2" x="190" y="84" width="30" height="9" rx="4.5"/>
    <rect class="pl-bar" style="--i:3" x="206" y="100" width="26" height="9" rx="4.5"/>
    <path class="pl-draw pl-dep" style="--i:0" pathLength="1" d="M168 56.5h-4v11.5"/>
    <path class="pl-draw pl-dep" style="--i:1" pathLength="1" d="M200 72.5h-4v11.5"/>
    <path class="pl-draw pl-dep" style="--i:2" pathLength="1" d="M220 88.5h-2v11.5"/>
  </g>
</svg>`;

class PlLoader extends HTMLElement {
  connectedCallback() {
    if (this.firstChild) return;
    const label = this.getAttribute('label') || 'Loading…';
    this.setAttribute('role', 'status');
    this.innerHTML = `<div class="pl-art">${SVG}</div><p class="pl-label"></p>`;
    this.querySelector('.pl-label').textContent = label;
  }
}
if (!customElements.get('pl-loader')) customElements.define('pl-loader', PlLoader);

/** Convenience for JS views: a loader element with a label. */
export const loader = (label = 'Loading…') => {
  const el = document.createElement('pl-loader');
  el.setAttribute('label', label);
  return el;
};
