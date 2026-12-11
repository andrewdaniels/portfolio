// Builds the agreement PDF from an accepted proposal: the Master Services Agreement (msa.mjs)
// filled in with the client's details, then the proposal as Exhibit A (Statement of Work),
// with one signature block for both parties on the final page.
import { PDFDocument, rgb } from 'pdf-lib';
import { winAnsiText, fmtDate, figtree } from './esign.mjs';
import { DESIGNER, msaIntro, msaSections, rateText, revisionsText } from './msa.mjs';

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

export async function buildSow({ proposal, acceptedAt }) {
  const pdf = await PDFDocument.create();
  const { regular: font, bold } = await figtree(pdf);
  const t = (s) => winAnsiText(s);

  let page, y;
  const newPage = () => { page = pdf.addPage([W, H]); y = H - M; };
  const need = (h) => { if (y - h < M + 24) newPage(); };

  /** Splits "plain **bold** plain" into words tagged with their font. */
  const words = (s, base) => {
    const out = [];
    String(s || '').split(/(\*\*[^*]+\*\*)/).forEach((part) => {
      const isBold = /^\*\*[^*]+\*\*$/.test(part);
      const f = isBold ? bold : base;
      t(isBold ? part.slice(2, -2) : part).split(/(\s+)/).forEach((w) => { if (w) out.push({ w, f }); });
    });
    return out;
  };
  /** Wraps rich text into lines of runs. */
  const wrapRich = (s, base, size, width) => {
    const lines = []; let line = [], lw = 0;
    for (const tok of words(s, base)) {
      const space = /^\s+$/.test(tok.w);
      if (space) { if (line.length) { line.push({ w: ' ', f: tok.f }); lw += tok.f.widthOfTextAtSize(' ', size); } continue; }
      const tw = tok.f.widthOfTextAtSize(tok.w, size);
      if (lw + tw > width && line.length) {
        while (line.length && line[line.length - 1].w === ' ') line.pop();
        lines.push(line); line = []; lw = 0;
      }
      line.push(tok); lw += tw;
    }
    while (line.length && line[line.length - 1].w === ' ') line.pop();
    if (line.length) lines.push(line);
    return lines.length ? lines : [[]];
  };
  const wrap = (s, f, size, width) => wrapRich(String(s || '').replace(/\*\*/g, ''), f, size, width).map((l) => l.map((r) => r.w).join(''));
  const drawRuns = (runs, x, yy, size, color) => {
    let cx = x;
    for (const r of runs) { page.drawText(r.w, { x: cx, y: yy, size, font: r.f, color }); cx += r.f.widthOfTextAtSize(r.w, size); }
  };
  const text = (s, { f = font, size = 10, color = INK, x = M, width = W - 2 * M, lead = 1.45, after = 7 } = {}) => {
    for (const l of wrapRich(s, f, size, width)) {
      need(size * lead);
      drawRuns(l, x, y - size, size, color);
      y -= size * lead;
    }
    y -= after;
  };
  const rule = (after = 14) => { need(after); page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.75, color: LINE }); y -= after; };
  const heading = (s, size = 12.5) => { need(52); y -= 8; text(s, { f: bold, size, after: 5 }); };
  const sub = (s) => { need(40); y -= 2; text(s, { f: bold, size: 10.5, after: 3 }); };
  const bodyBlocks = (body) => {
    for (const b of blocks(body)) {
      if (b.bullet) {
        const lines = wrap(b.text, font, 10, W - 2 * M - 14);
        need(15);
        page.drawText('-', { x: M + 2, y: y - 10, size: 10, font, color: SOFT });
        lines.forEach((l) => { need(14.5); page.drawText(l, { x: M + 14, y: y - 10, size: 10, font, color: INK }); y -= 14.5; });
        y -= 3;
      } else text(b.text);
    }
  };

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

  const p = proposal, client = p.client || {}, ag = p.agreement || {};
  const legal = client.legalName || client.company || client.name;
  const effective = fmtDate(acceptedAt);

  // ---- Master Services Agreement ----
  newPage();
  text('Master Services Agreement', { f: bold, size: 22, lead: 1.25, after: 2 });
  text(DESIGNER.legalName, { size: 11, color: SOFT, after: 14 });
  text(msaIntro({ client, effective }), { after: 10 });
  for (const [h, paras] of msaSections({ hourlyRate: ag.hourlyRate })) {
    heading(h);
    paras.forEach((para) => text(para, /^\([a-d]\)/.test(para) ? { x: M + 14, width: W - 2 * M - 14, after: 4 } : {}));
  }
  y -= 4;
  text('The Parties have signed this Agreement as of the Effective Date. Signatures for this Agreement and Exhibit A appear at the end of this document.', { color: SOFT });

  // ---- Exhibit A: Statement of Work ----
  newPage();
  text('EXHIBIT A', { f: bold, size: 9, color: SOFT, after: 4 });
  text('Statement of Work', { f: bold, size: 22, lead: 1.25, after: 2 });
  text(`SOW No. 01 under the Master Services Agreement dated ${effective}`, { size: 11, color: SOFT, after: 12 });
  text(`This Statement of Work is entered into between ${DESIGNER.legalName} ("Designer") and ${legal} ("Client") and is governed by the Master Services Agreement between them.`, { after: 10 });
  rule(10);

  let n = 0;
  const num = (s) => `${++n}. ${s}`;
  heading(num('Project Overview'));
  text(`**${p.title}.** ${p.subtitle || ''}`.trim());
  if (p.intro) bodyBlocks(p.intro);

  heading(num('Scope and Deliverables'));
  for (const s of p.sections || []) { if (s.heading) sub(s.heading); bodyBlocks(s.body); }
  if (ag.outOfScope) text(`**Out of scope:** ${ag.outOfScope.replace(/\s*\n\s*/g, ' ')} Any of these can be added through a change order under Section 5 of the Agreement.`);

  heading(num('Revisions'));
  text(`Includes ${revisionsText(ag.revisions)} of consolidated revisions per deliverable. Additional rounds are billed under Section 5 of the Agreement.`);

  heading(num('Timeline'));
  text('Estimated timeline below, starting once this SOW is signed and the deposit is received. The schedule may be changed only by mutual written agreement.');
  if (p.timeline?.length) {
    table(
      [{ label: 'Phase', width: 0.3 }, { label: 'Duration', width: 0.18 }, { label: 'Details', width: 0.52 }],
      p.timeline.map((r) => [r.phase, r.duration, r.detail || '']),
    );
  }

  heading(num('Fees and Payment'));
  const items = p.pricing?.items || [];
  if (items.length) {
    const cur = p.pricing.currency || 'USD';
    const total = items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    table(
      [{ label: 'Item', width: 0.32 }, { label: 'Details', width: 0.46 }, { label: 'Amount', width: 0.22, align: 'right' }],
      [...items.map((i) => [i.item, i.detail || '', money(Number(i.amount), cur)]), ['Total', '', money(total, cur)]],
      { boldLast: true },
    );
  }
  if (p.pricing?.terms) blocks(p.pricing.terms).forEach((b) => text(b.bullet ? `- ${b.text}` : b.text));
  else text('50% due on signing, before work begins. 50% due on delivery of the final deliverables.');
  text(`Hourly rate for out-of-scope work: ${rateText(ag.hourlyRate)}`);

  heading(num('Client Contact and Inputs'));
  text(`**Primary contact:** ${[client.name, client.title].filter(Boolean).join(', ')} (${client.email})`, { after: 3 });
  text(`**Client will provide:** ${ag.clientInputs || 'brand assets, product access, relevant requirements, and availability for a kickoff call and timely feedback.'}`);

  if (ag.specificTerms) {
    heading(num('Project-Specific Terms'));
    bodyBlocks(ag.specificTerms);
  }

  // ---- Signatures ----
  need(300);
  y -= 6; rule(18);
  text('Signatures', { f: bold, size: 13, after: 4 });
  text('By signing below, each Party agrees to the Master Services Agreement and Exhibit A (Statement of Work) above.', { color: SOFT, after: 22 });
  const colW = (W - 2 * M - 32) / 2;
  const top = y, pageIndex = pdf.getPageCount() - 1;
  const fields = [];
  const frac = (x, yy, w, h) => ({ x: x / W, y: (H - yy) / H, w: w / W, h: h / H });
  const parties = [
    ['Designer', DESIGNER.legalName, 'sender', [`Title: ${DESIGNER.title}`, `Email: ${DESIGNER.email}`, `Address: ${DESIGNER.address}`]],
    ['Client', legal, 'signer', [client.title && `Title: ${client.title}`, `Email: ${client.email}`, client.address && `Address: ${client.address}`].filter(Boolean)],
  ];
  parties.forEach(([role, org, who, info], i) => {
    const x = M + i * (colW + 32);
    page.drawText(role.toUpperCase(), { x, y: top - 9, size: 8, font: bold, color: SOFT });
    wrap(org, bold, 10.5, colW).slice(0, 2).forEach((l, j) => page.drawText(l, { x, y: top - 24 - j * 13, size: 10.5, font: bold, color: INK }));
    const lineY = top - 84;
    page.drawLine({ start: { x, y: lineY }, end: { x: x + colW, y: lineY }, thickness: 0.75, color: INK });
    page.drawText('Signature', { x, y: lineY - 12, size: 8, font, color: SOFT });
    fields.push({ page: pageIndex, type: 'signature', role: who, label: '', ...frac(x, lineY + 40, colW, 38) });
    const nameY = lineY - 44, dateY = lineY - 84;
    [[nameY, 'Name', 'name'], [dateY, 'Date', 'date']].forEach(([ly, label, type]) => {
      page.drawLine({ start: { x, y: ly }, end: { x: x + colW, y: ly }, thickness: 0.5, color: LINE });
      page.drawText(label, { x, y: ly - 12, size: 8, font, color: SOFT });
      fields.push({ page: pageIndex, type, role: who, label: '', ...frac(x, ly + 2 + 14, colW, 14) });
    });
    let iy = dateY - 32;
    info.forEach((s) => wrap(s, font, 8.5, colW).forEach((l) => { page.drawText(l, { x, y: iy, size: 8.5, font, color: SOFT }); iy -= 12; }));
  });
  pdf.setTitle(`${t(p.title)} - MSA and Statement of Work`);
  pdf.setAuthor(DESIGNER.legalName);
  return { bytes: await pdf.save(), fields };
}
