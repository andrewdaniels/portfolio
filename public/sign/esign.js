// Shared browser helpers for the signing pages.
import * as pdfjs from '/sign/vendor/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = '/sign/vendor/pdf.worker.min.mjs';

export const $ = (s, el = document) => el.querySelector(s);
export const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((k) => k != null));
  return el;
};

/** Renders every page of a PDF into `container`. Returns the page wrappers (position:relative). */
export async function renderPdf(data, container) {
  const doc = await pdfjs.getDocument({ data }).promise;
  container.innerHTML = '';
  const width = Math.min(container.clientWidth || 816, 900);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: (width / base.width) * dpr });
    const canvas = h('canvas', { width: vp.width, height: vp.height });
    const wrap = h('div', { class: 'pdf-page', 'data-page': n - 1 }, canvas);
    wrap.style.aspectRatio = `${base.width} / ${base.height}`;
    container.append(wrap);
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    pages.push(wrap);
  }
  return pages;
}

export { SIG_STYLES, fontsReady, signatureWriter } from '/sign/sig-writer.js';
import { SIG_STYLES } from '/sign/sig-writer.js';

/**
 * Signature pad: pick a typed style or draw one.
 * Returns { el, toPng(), toVector(), isEmpty(), setName(name) }.
 */
export function signaturePad({ typedName = '' } = {}) {
  let mode = 'type', drawn = false, name = typedName, style = SIG_STYLES[0];
  const canvas = h('canvas', { class: 'sig-canvas', width: 1200, height: 360, 'aria-label': 'Draw your signature here' });
  const ctx = canvas.getContext('2d');
  const hint = h('div', { class: 'sig-hint' }, 'Draw your signature');
  const clearBtn = h('button', { type: 'button', class: 'ghost', onclick: clear, hidden: true }, 'Clear');
  const tabs = h('div', { class: 'seg', role: 'tablist' },
    h('button', { type: 'button', class: 'on', role: 'tab', onclick: () => setMode('type') }, 'Choose a style'),
    h('button', { type: 'button', role: 'tab', onclick: () => setMode('draw') }, 'Draw'),
    clearBtn);
  const options = SIG_STYLES.map((st) => {
    const b = h('button', { type: 'button', class: 'sig-style', role: 'radio', 'aria-checked': String(st === style), onclick: () => pick(st) },
      h('span', { class: 'sig-style-dot' }), h('span', { class: 'sig-style-name' }));
    b.lastChild.style.fontFamily = `"${st.family}", cursive`;
    b.lastChild.style.fontSize = `${30 * st.size}px`;
    return b;
  });
  const typePane = h('div', { class: 'sig-styles', role: 'radiogroup', 'aria-label': 'Signature style' }, ...options);
  const drawPane = h('div', { class: 'sig-area', hidden: true }, canvas, hint);
  const el = h('div', { class: 'sig-pad' }, tabs, typePane, drawPane);

  function paintNames() { options.forEach((b) => (b.lastChild.textContent = name || 'Your name')); }
  function pick(st) {
    style = st;
    options.forEach((b, i) => { b.classList.toggle('on', SIG_STYLES[i] === st); b.setAttribute('aria-checked', String(SIG_STYLES[i] === st)); });
  }
  let strokes = [], t0 = 0; // the drawn strokes as [x, y, ms] points, so the signature can be replayed
  function clear() { ctx.clearRect(0, 0, canvas.width, canvas.height); drawn = false; hint.hidden = false; strokes = []; }
  function setMode(m) {
    mode = m;
    tabs.children[0].classList.toggle('on', m === 'type');
    tabs.children[1].classList.toggle('on', m === 'draw');
    typePane.hidden = m !== 'type';
    drawPane.hidden = clearBtn.hidden = m !== 'draw';
  }
  let last = null;
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * canvas.width, ((e.clientY - r.top) / r.height) * canvas.height];
  };
  const stamp = (p) => [Math.round(p[0]), Math.round(p[1]), Math.round(performance.now() - t0)];
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); last = pos(e); hint.hidden = true;
    if (!strokes.length) t0 = performance.now();
    strokes.push([stamp(last)]);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!last) return;
    const p = pos(e);
    const cur = strokes[strokes.length - 1], prev = cur[cur.length - 1];
    if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) >= 2) cur.push(stamp(p));
    ctx.strokeStyle = '#101416'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke();
    last = p; drawn = true;
  });
  ['pointerup', 'pointercancel'].forEach((t) => canvas.addEventListener(t, () => {
    if (last && strokes[strokes.length - 1].length < 2) strokes.pop(); // a tap leaves no ink on the canvas either
    last = null;
  }));
  pick(style); paintNames();

  /** Crop a canvas to its ink and return a PNG data URL. */
  function cropped(c) {
    const g = c.getContext('2d'), { width, height } = c;
    const px = g.getImageData(0, 0, width, height).data;
    let x0 = width, y0 = height, x1 = 0, y1 = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (px[(y * width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 <= x0) return null;
    const pad = 12;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(width, x1 + pad); y1 = Math.min(height, y1 + pad);
    const out = h('canvas', { width: x1 - x0, height: y1 - y0 });
    out.getContext('2d').drawImage(c, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
    return out.toDataURL('image/png');
  }

  return {
    el,
    isEmpty: () => (mode === 'draw' ? !drawn : !name),
    setName(n) { name = n; paintNames(); },
    /**
     * How the signature was made, so the confirmation page can write it out again:
     * the drawn strokes (cropped to the ink, with timings) or the typed name and style.
     */
    toVector() {
      if (mode === 'draw') {
        const pts = strokes.flat();
        if (!drawn || !pts.length || pts.length > 4000) return null;
        const pad = 6, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
        return { kind: 'draw', w: Math.max(...xs) + pad - x0, h: Math.max(...ys) + pad - y0, lw: 7,
          strokes: strokes.map((st) => st.map(([x, y, ms]) => [x - x0, y - y0, ms])) };
      }
      return name ? { kind: 'type', text: name, style: style.id } : null;
    },
    /** PNG cropped to the ink, or null if there's nothing to sign with. */
    toPng() {
      if (mode === 'draw') return drawn ? cropped(canvas) : null;
      if (!name) return null;
      const c = h('canvas', { width: 1400, height: 360 }), g = c.getContext('2d');
      let size = 150 * style.size;
      const font = () => `${size}px "${style.family}", cursive`;
      g.font = font();
      while (g.measureText(name).width > c.width - 120 && size > 30) { size -= 6; g.font = font(); }
      g.fillStyle = '#101416'; g.textBaseline = 'middle';
      g.fillText(name, 60, c.height / 2);
      return cropped(c);
    },
  };
}

export const today = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
export const TYPE_LABEL = { signature: 'Signature', name: 'Full name', date: 'Date', text: 'Text' };
