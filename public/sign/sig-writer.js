// Signature styles and the hand-writing animation. No PDF code, so the proposal page can use it too.
/** Typed signature styles. The fonts are self-hosted in /sign/fonts (see esign.css). */
export const SIG_STYLES = [
  { id: 'vibes', family: 'Sig Great Vibes', size: 1 },
  { id: 'delafield', family: 'Sig Mrs Saint Delafield', size: 1.1 },
  { id: 'allura', family: 'Sig Allura', size: 1.05 },
  { id: 'dancing', family: 'Sig Dancing Script', size: 0.95 },
];
export const fontsReady = Promise.all(SIG_STYLES.map((st) => document.fonts.load(`64px "${st.family}"`).catch(() => null)));

const SVG_NS = 'http://www.w3.org/2000/svg';
const svgNode = (tag, attrs = {}) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
/** A smooth path through the points: quadratic curves between midpoints. */
function strokePath(pts) {
  if (pts.length < 3) return `M${pts[0][0]} ${pts[0][1]}L${pts[pts.length - 1][0]} ${pts[pts.length - 1][1]}`;
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], [nx, ny] = pts[i + 1];
    d += `Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return d + `L${lx} ${ly}`;
}

/**
 * Draws a signature out by hand. `vec` comes from signaturePad().toVector().
 * Drawn signatures replay stroke by stroke at the pace they were written (sped up to fit `max` ms);
 * typed ones trace each letter's outline left to right, then fill in.
 * Returns { el, duration, play(delay) → Promise, show() }. It stays hidden until play() or show().
 */
export function signatureWriter(vec, { max = 1800, ink = 'currentColor' } = {}) {
  const svg = svgNode('svg', { class: 'sig-svg', role: 'img' });
  svg.style.visibility = 'hidden'; // until play() (or show()) takes over
  if (vec?.kind === 'draw') {
    svg.setAttribute('viewBox', `0 0 ${vec.w} ${vec.h}`);
    const paths = vec.strokes.map((st) => {
      const p = svgNode('path', { d: strokePath(st), fill: 'none', stroke: ink, 'stroke-width': vec.lw || 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      svg.append(p);
      return p;
    });
    // Real timings, with long pauses between strokes trimmed, then scaled to fit `max`.
    const spans = vec.strokes.map((st) => Math.max(40, st[st.length - 1][2] - st[0][2]));
    const gaps = vec.strokes.map((st, i) => (i ? Math.min(160, Math.max(0, st[0][2] - vec.strokes[i - 1].at(-1)[2])) : 0));
    const total = spans.reduce((a, b) => a + b, 0) + gaps.reduce((a, b) => a + b, 0);
    const k = Math.min(1, max / total);
    const duration = total * k;
    return {
      el: svg, duration,
      show() { svg.style.visibility = ''; },
      play(delay = 0) {
        svg.style.visibility = '';
        let t = delay;
        const runs = paths.map((p, i) => {
          const len = p.getTotalLength() + 1;
          p.style.strokeDasharray = `${len} ${len}`;
          p.style.strokeDashoffset = len;
          t += gaps[i] * k;
          const a = p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
            { duration: spans[i] * k, delay: t, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'both' });
          t += spans[i] * k;
          return a.finished.then(() => { p.style.strokeDasharray = 'none'; });
        });
        return Promise.all(runs);
      },
    };
  }
  // Typed: an SVG text in the chosen script font.
  const st = SIG_STYLES.find((x) => x.id === vec?.style) || SIG_STYLES[0];
  const size = 100 * st.size;
  const text = svgNode('text', { x: 8, y: size * 0.95, fill: ink, stroke: ink, 'stroke-width': 1.2, 'stroke-linejoin': 'round' });
  text.style.font = `${size}px "${st.family}", cursive`;
  text.textContent = vec?.text || '';
  svg.append(text);
  // Size the viewBox to the text once it's in the page and the font has loaded.
  const fit = () => {
    try {
      const b = text.getBBox();
      if (b.width) svg.setAttribute('viewBox', `${b.x - 8} ${b.y - 4} ${b.width + 16} ${b.height + 8}`);
    } catch { /* not rendered yet */ }
  };
  const duration = Math.min(max, 500 + (vec?.text || '').length * 90);
  return {
    el: svg, duration, fit,
    show() { fit(); svg.style.visibility = ''; },
    play(delay = 0) {
      fit();
      svg.style.visibility = '';
      const opts = { duration, delay, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'both' };
      // The pen sweeps across as each letter's outline traces in, then the letters fill.
      text.style.strokeDasharray = '600 600';
      const sweep = svg.animate([{ clipPath: 'inset(-10% 100% -10% 0)' }, { clipPath: 'inset(-10% 0 -10% 0)' }], opts);
      text.animate([{ strokeDashoffset: 600 }, { strokeDashoffset: 0 }], { ...opts, duration: duration * 1.1 });
      const fill = text.animate([{ fillOpacity: 0 }, { fillOpacity: 0, offset: 0.4 }, { fillOpacity: 1 }],
        { duration: duration + 350, delay, easing: 'ease-out', fill: 'both' });
      return Promise.all([sweep.finished, fill.finished]).then(() => { text.style.strokeDasharray = 'none'; });
    },
  };
}
