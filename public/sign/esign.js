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

/** A small draw-or-type signature pad. Returns { el, toPng(), isEmpty(), setName(name) }. */
export function signaturePad({ typedName = '' } = {}) {
  let mode = 'draw', drawn = false, name = typedName;
  const canvas = h('canvas', { class: 'sig-canvas', width: 1200, height: 360, 'aria-label': 'Signature area' });
  const ctx = canvas.getContext('2d');
  const hint = h('div', { class: 'sig-hint' }, 'Draw your signature');
  const tabs = h('div', { class: 'seg' },
    h('button', { type: 'button', class: 'on', onclick: () => setMode('draw') }, 'Draw'),
    h('button', { type: 'button', onclick: () => setMode('type') }, 'Type'),
    h('button', { type: 'button', class: 'ghost', onclick: clear }, 'Clear'));
  const el = h('div', { class: 'sig-pad' }, tabs, h('div', { class: 'sig-area' }, canvas, hint));

  function clear() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawn = false;
    if (mode === 'type') drawTyped();
    hint.hidden = mode === 'type';
  }
  function setMode(m) {
    mode = m;
    tabs.children[0].classList.toggle('on', m === 'draw');
    tabs.children[1].classList.toggle('on', m === 'type');
    canvas.style.cursor = m === 'draw' ? 'crosshair' : 'default';
    clear();
  }
  function drawTyped() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!name) { hint.hidden = false; hint.textContent = 'Type your name above'; return; }
    hint.hidden = true;
    let size = 150;
    const font = (s) => `italic ${s}px "Snell Roundhand", "Segoe Script", "Brush Script MT", "Apple Chancery", cursive`;
    ctx.font = font(size);
    while (ctx.measureText(name).width > canvas.width - 80 && size > 30) ctx.font = font((size -= 6));
    ctx.fillStyle = '#101416';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 40, canvas.height / 2);
  }
  let last = null;
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * canvas.width, ((e.clientY - r.top) / r.height) * canvas.height];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'draw') return;
    canvas.setPointerCapture(e.pointerId);
    last = pos(e);
    hint.hidden = true;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!last) return;
    const p = pos(e);
    ctx.strokeStyle = '#101416'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke();
    last = p; drawn = true;
  });
  ['pointerup', 'pointercancel'].forEach((t) => canvas.addEventListener(t, () => (last = null)));

  if (typedName) setMode('type');

  return {
    el,
    isEmpty: () => (mode === 'draw' ? !drawn : !name),
    setName(n) { name = n; if (mode === 'type') drawTyped(); },
    /** PNG cropped to the ink. */
    toPng() {
      const { width, height } = canvas;
      const px = ctx.getImageData(0, 0, width, height).data;
      let x0 = width, y0 = height, x1 = 0, y1 = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        if (px[(y * width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 <= x0) return null;
      const pad = 12;
      x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(width, x1 + pad); y1 = Math.min(height, y1 + pad);
      const out = h('canvas', { width: x1 - x0, height: y1 - y0 });
      out.getContext('2d').drawImage(canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
      return out.toDataURL('image/png');
    },
  };
}

export const today = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
export const TYPE_LABEL = { signature: 'Signature', name: 'Full name', date: 'Date', text: 'Text' };
