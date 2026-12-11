// Builds the Statement of Work PDF from an accepted proposal, appended to the MSA template
// when there is one, with signature fields placed on the final page.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { winAnsiText, fmtDate } from './esign.mjs';

const W = 612, H = 792, M = 64; // US Letter, 64pt margins
const INK = rgb(0.063, 0.078, 0.086), SOFT = rgb(0.384, 0.4, 0.412), LINE = rgb(0.86, 0.88, 0.9);

export const money = (n, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n || 0);

/** Splits body text into blocks: paragraphs and "- " bullet lines. Strips **bold** markers. */
export function blocks(text) {
  const out = [];
  for (const chunk of String(text || '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines.every((l) => /^[-*] /.test(l))) lines.forEach((l) => out.push({ bullet: true, text: l.slice(2) }));
    else out.push({ text: lines.join(' ') });
  }
  return out.map((b) => ({ ...b, text: b.text.replace(/\*\*(.+?)\*\*/g, '$1') }));
}

export async function buildSow({ proposal, msaBytes, acceptedAt }) {
  const pdf = msaBytes ? await PDFDocument.load(msaBytes) : await PDFDocument.create();
  const offset = pdf.getPageCount();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const t = (s) => winAnsiText(s);

  let page, y;
  const newPage = () => { page = pdf.addPage([W, H]); y = H - M; };
  const need = (h) => { if (y - h < M + 24) newPage(); };
  const wrap = (s, f, size, width) => {
    const words = t(s).split(/\s+/).filter(Boolean), lines = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > width && line) { lines.push(line); line = w; } else line = next;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  };
  const text = (s, { f = font, size = 10.5, color = INK, x = M, width = W - 2 * M, lead = 1.45, after = 8 } = {}) => {
    for (const l of wrap(s, f, size, width)) {
      need(size * lead);
      page.drawText(l, { x, y: y - size, size, font: f, color });
      y -= size * lead;
    }
    y -= after;
  };
  const rule = (after = 14) => { need(after); page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.75, color: LINE }); y -= after; };
  const heading = (s) => { need(48); y -= 8; text(s, { f: bold, size: 13, after: 6 }); };

  /** A simple table. cols: [{ label, width (fraction), align }]. Last row can be bold (totals). */
  const table = (cols, rows, { boldLast = false } = {}) => {
    const total = W - 2 * M, pad = 6, size = 9.5;
    const xs = []; let acc = M;
    cols.forEach((c) => { xs.push(acc); acc += c.width * total; });
    const drawRow = (cells, f, color, header = false) => {
      const wrapped = cells.map((c, i) => wrap(c, f, size, cols[i].width * total - pad * 2));
      const h = Math.max(...wrapped.map((w) => w.length)) * size * 1.4 + pad * 2;
      need(h);
      if (header) page.drawRectangle({ x: M, y: y - h, width: total, height: h, color: rgb(0.945, 0.957, 0.969) });
      wrapped.forEach((lines, i) => lines.forEach((l, j) => {
        const w = f.widthOfTextAtSize(l, size);
        const x = cols[i].align === 'right' ? xs[i] + cols[i].width * total - pad - w : xs[i] + pad;
        page.drawText(l, { x, y: y - pad - size - j * size * 1.4 + 1, size, font: f, color });
      }));
      y -= h;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: LINE });
    };
    need(90); // keep the header with its first rows
    drawRow(cols.map((c) => c.label), bold, SOFT, true);
    rows.forEach((r, i) => drawRow(r, boldLast && i === rows.length - 1 ? bold : font, INK));
    y -= 14;
  };

  // ---- Header ----
  newPage();
  const p = proposal, client = p.client || {};
  const company = client.company || client.name;
  text('STATEMENT OF WORK', { f: bold, size: 9, color: SOFT, after: 4 });
  text(p.title, { f: bold, size: 22, lead: 1.25, after: 10 });
  text(`Between Andrew Daniels Design ("Designer") and ${company} ("Client"). Effective ${fmtDate(acceptedAt)}.`, { color: SOFT, after: 6 });
  text(msaBytes
    ? 'This Statement of Work is issued under, and governed by, the Master Services Agreement between the parties that precedes it in this document.'
    : 'This Statement of Work is issued under, and governed by, the Master Services Agreement between the parties.', { color: SOFT, after: 14 });
  rule(18);

  // ---- Scope sections ----
  const secs = [...(p.intro ? [{ heading: 'Overview', body: p.intro }] : []), ...(p.sections || [])];
  for (const s of secs) {
    heading(s.heading);
    for (const b of blocks(s.body)) {
      if (b.bullet) {
        const lines = wrap(b.text, font, 10.5, W - 2 * M - 14);
        need(15);
        page.drawText('-', { x: M + 2, y: y - 10.5, size: 10.5, font, color: SOFT });
        lines.forEach((l) => { need(15); page.drawText(l, { x: M + 14, y: y - 10.5, size: 10.5, font, color: INK }); y -= 15; });
        y -= 3;
      } else text(b.text);
    }
  }

  // ---- Timeline ----
  if (p.timeline?.length) {
    heading('Timeline');
    table(
      [{ label: 'Phase', width: 0.3 }, { label: 'Duration', width: 0.18 }, { label: 'Details', width: 0.52 }],
      p.timeline.map((r) => [r.phase, r.duration, r.detail || '']),
    );
  }

  // ---- Pricing ----
  const items = p.pricing?.items || [];
  if (items.length) {
    heading('Investment');
    const cur = p.pricing.currency || 'USD';
    const total = items.reduce((n, i) => n + (Number(i.amount) || 0), 0);
    table(
      [{ label: 'Item', width: 0.32 }, { label: 'Details', width: 0.46 }, { label: 'Amount', width: 0.22, align: 'right' }],
      [...items.map((i) => [i.item, i.detail || '', money(Number(i.amount), cur)]), ['Total', '', money(total, cur)]],
      { boldLast: true },
    );
    if (p.pricing.terms) { heading('Payment terms'); blocks(p.pricing.terms).forEach((b) => text(b.bullet ? `- ${b.text}` : b.text)); }
  }

  // ---- Signatures ----
  need(220);
  y -= 6; rule(18);
  text('Signatures', { f: bold, size: 13, after: 4 });
  text('By signing below, the parties agree to the Master Services Agreement and this Statement of Work.', { color: SOFT, after: 22 });
  const colW = (W - 2 * M - 32) / 2;
  const top = y, pageIndex = pdf.getPageCount() - 1;
  const fields = [];
  const frac = (x, yy, w, h) => ({ x: x / W, y: (H - yy) / H, w: w / W, h: h / H });
  [['Designer', 'Andrew Daniels Design', 'sender'], ['Client', company, 'signer']].forEach(([role, org, who], i) => {
    const x = M + i * (colW + 32);
    page.drawText(role.toUpperCase(), { x, y: top - 9, size: 8, font: bold, color: SOFT });
    page.drawText(t(org), { x, y: top - 24, size: 10.5, font: bold, color: INK });
    const lineY = top - 84;
    page.drawLine({ start: { x, y: lineY }, end: { x: x + colW, y: lineY }, thickness: 0.75, color: INK });
    page.drawText('Signature', { x, y: lineY - 12, size: 8, font, color: SOFT });
    fields.push({ page: pageIndex, type: 'signature', role: who, label: '', ...frac(x, lineY + 40, colW, 38) });
    // name + date lines
    const nameY = lineY - 44, dateY = lineY - 84;
    [[nameY, 'Name', 'name'], [dateY, 'Date', 'date']].forEach(([ly, label, type]) => {
      page.drawLine({ start: { x, y: ly }, end: { x: x + colW, y: ly }, thickness: 0.5, color: LINE });
      page.drawText(label, { x, y: ly - 12, size: 8, font, color: SOFT });
      fields.push({ page: pageIndex, type, role: who, label: '', ...frac(x, ly + 2 + 14, colW, 14) });
    });
  });
  pdf.setTitle(`${t(p.title)} - MSA and Statement of Work`);
  pdf.setAuthor('Andrew Daniels Design');
  return { bytes: await pdf.save(), fields, sowStartPage: offset };
}
