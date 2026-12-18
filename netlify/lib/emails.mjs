// Branded HTML emails (dark), matching the Figma "Emails — dark templates" section.
// Email clients ignore most modern CSS, so everything is tables with inline styles and solid colours.
// Each template returns { subject, preheader, html, text, attachments? }.

const C = {
  page: '#0b0f11', panel: '#101416', card: '#161c20', inset: '#1b2226', line: '#262f35', strong: '#3a454c',
  ink: '#f4f4f2', soft: '#9aa0a4', faint: '#6f767b', btn: '#eceef1', btnBorder: '#d5dae7', btnLabel: '#161b1e',
  bar: '#232b30', barBorder: '#2e383e', barAccent: '#4a565e', cur: '#1f3550', curAccent: '#7fb2ff', done: '#17332d', doneAccent: '#3cbc9f', red: '#c2271d',
};
const FONT = 'Figtree,Helvetica,Arial,sans-serif';
const SITE = 'https://andrewdaniels.design';
const CAL = 'https://cal.com/andrew-daniels-design/30min';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- building blocks ----------
const p = (html, { size = 16, color = C.soft, lh = 26, mt = 0, weight = 400 } = {}) =>
  `<p style="margin:${mt}px 0 0;font-family:${FONT};font-size:${size}px;line-height:${lh}px;color:${color};font-weight:${weight}">${html}</p>`;
const eyebrow = (s, mt = 0) =>
  `<p style="margin:${mt}px 0 0;font-family:${FONT};font-size:12px;line-height:16px;letter-spacing:.08em;text-transform:uppercase;font-weight:600;color:${C.faint}">${esc(s)}</p>`;
const heading = (eye, title) => `${eyebrow(eye)}<h1 style="margin:8px 0 0;font-family:${FONT};font-size:26px;line-height:32px;letter-spacing:-.01em;font-weight:700;color:${C.ink}">${esc(title)}</h1>`;
const gap = (h) => `<div style="height:${h}px;line-height:${h}px;font-size:1px">&nbsp;</div>`;

export function button(href, label, style = 'primary') {
  const s = style === 'primary'
    ? `background:${C.btn};background-image:linear-gradient(155deg,#f9fafc 0%,#eceef1 50%,#e6e9ec 100%);color:${C.btnLabel};border:1px solid ${C.btnBorder}`
    : style === 'secondary' ? `background:${C.panel};color:${C.ink};border:1px solid ${C.strong}` : `background:transparent;color:${C.ink};border:1px solid transparent`;
  return `<a href="${esc(href)}" style="${s};display:inline-block;padding:12px 20px;border-radius:10px;font-family:${FONT};font-size:15px;line-height:20px;font-weight:600;text-decoration:none">${esc(label)}</a>`;
}
const actions = (...btns) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px"><tr>${btns.map((b, i) => `<td style="padding-right:${i < btns.length - 1 ? 10 : 0}px">${b}</td>`).join('')}</tr></table>`;

/** A row of label / value / sub cells in an inset box. */
function details(items) {
  const w = Math.floor(100 / items.length);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;background:${C.inset};border:1px solid ${C.line};border-radius:10px"><tr>${items.map(([l, v, s]) =>
    `<td width="${w}%" valign="top" style="padding:16px 18px">${p(esc(l), { size: 12, lh: 16, color: C.faint, weight: 600 })}${p(esc(v), { size: 15, lh: 22, color: C.ink, weight: 600, mt: 2 })}${s ? p(esc(s), { size: 13, lh: 18, color: C.soft }) : ''}</td>`).join('')}</tr></table>`;
}

/** Numbered steps ("What happens next"). */
function steps(title, list) {
  return `${eyebrow(title, 28)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px">${list.map(([when, t, d], i) =>
    `<tr><td width="38" valign="top" style="padding-top:12px"><div style="width:24px;height:24px;line-height:24px;border-radius:12px;background:${C.inset};border:1px solid ${C.line};text-align:center;font-family:${FONT};font-size:12px;font-weight:700;color:${C.ink}">${i + 1}</div></td>
      <td valign="top" style="padding-top:10px">${p(esc(when), { size: 12, lh: 16, color: C.faint, weight: 600 })}${p(esc(t), { size: 15, lh: 22, color: C.ink, weight: 600, mt: 2 })}${d ? p(esc(d), { size: 14, lh: 21 }) : ''}</td></tr>`).join('')}</table>`;
}

const DAY = 864e5;
const parse = (s) => Date.parse(`${String(s).slice(0, 10)}T00:00:00Z`);
const md = (t, o = { month: 'short', day: 'numeric' }) => new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
export const fmtDay = (s) => md(parse(s), { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * The portal timeline, drawn with table cells: months and Monday dates on top, a faint line every
 * Monday, an ink line and flag for the kickoff, and one row per phase. Fixed 504px wide.
 * phases: [{ name, start, end, status? }] with YYYY-MM-DD dates.
 */
export function timeline(phases, kickoff) {
  const list = phases.filter((x) => x.start && x.end);
  if (!list.length) return '';
  const lo = Math.min(...list.map((x) => parse(x.start)), kickoff ? parse(kickoff) : Infinity);
  const hi = Math.max(...list.map((x) => parse(x.end)));
  let from = lo - 3 * DAY;
  while (new Date(from).getUTCDay() !== 1) from -= DAY;
  const days = Math.ceil((hi - from) / DAY / 7) * 7 + 7;
  const cw = Math.max(4, Math.floor(504 / days)), W = cw * days;
  const di = (s) => Math.round((parse(s) - from) / DAY);
  const k = kickoff ? di(kickoff) : -1;
  const isMon = (i) => new Date(from + i * DAY).getUTCDay() === 1;
  // Empty cells between a and b, split at Mondays and the kickoff so each can carry its line.
  const empty = (a, b, h) => {
    let out = '', s = a;
    for (let i = a + 1; i <= b; i++) if (i === b || isMon(i) || i === k || i === k + 1) {
      const line = s === k ? `border-left:2px solid ${C.ink};` : isMon(s) ? `border-left:1px solid ${C.line};` : '';
      out += `<td colspan="${i - s}" style="${line}height:${h}px;font-size:1px;line-height:1px">&nbsp;</td>`; s = i;
    }
    return out;
  };
  const sizer = `<tr>${Array.from({ length: days }, () => `<td width="${cw}" style="width:${cw}px;height:0;padding:0;font-size:0;line-height:0"></td>`).join('')}</tr>`;
  // Header: month names where a month starts (and at the left edge), Monday dates under them.
  let months = '', dates = '', s = 0;
  const labels = [];
  for (let i = 0; i < days; i++) { const d = new Date(from + i * DAY); if (i === 0 || d.getUTCDate() === 1) labels.push([i, md(from + i * DAY, { month: 'short' })]); }
  labels.forEach(([i, l], n) => { const end = n + 1 < labels.length ? labels[n + 1][0] : days; months += `<td colspan="${end - i}" style="padding:0 0 2px 4px;font-family:${FONT};font-size:11px;line-height:14px;font-weight:700;color:${C.soft};white-space:nowrap;overflow:hidden">${esc(l)}</td>`; });
  for (let i = 0; i < days; i++) if (isMon(i) || i === 0) {
    let e = i + 1; while (e < days && !isMon(e)) e++;
    dates += `<td colspan="${e - i}" style="padding:0 0 6px 4px;font-family:${FONT};font-size:11px;line-height:14px;font-weight:600;color:${C.faint};white-space:nowrap;overflow:hidden;border-bottom:1px solid ${C.line}">${isMon(i) && (e - i) * cw >= 18 ? new Date(from + i * DAY).getUTCDate() : '&nbsp;'}</td>`;
    i = e - 1;
  }
  const rows = [];
  if (k >= 0) {
    const flagSpan = Math.min(days - k, Math.ceil(124 / cw));
    rows.push(`<tr>${empty(0, k, 34)}<td colspan="${flagSpan}" style="border-left:2px solid ${C.ink};padding:8px 0 4px 6px;white-space:nowrap;overflow:hidden"><span style="display:inline-block;background:${C.ink};color:${C.panel};border-radius:4px;padding:2px 6px;font-family:${FONT};font-size:11px;line-height:14px;font-weight:700">Kickoff · ${esc(md(parse(kickoff)))}</span></td>${empty(k + flagSpan, days, 34)}</tr>`);
  }
  for (const ph of list) {
    const a = Math.max(0, di(ph.start)), b = Math.min(days, di(ph.end) + 1);
    const [bg, acc] = ph.status === 'current' ? [C.cur, C.curAccent] : ph.status === 'completed' ? [C.done, C.doneAccent] : [C.bar, C.barAccent];
    const weeks = Math.max(1, Math.round((b - a) / 7));
    const meta = (b - a) * cw >= 150 ? `<span style="color:${C.soft};font-weight:500">&nbsp;&nbsp;${weeks} wk${weeks > 1 ? 's' : ''}</span>` : '';
    rows.push(`<tr>${empty(0, a, 40)}<td colspan="${b - a}" style="padding:6px 0"><div style="background:${bg};border:1px solid ${C.barBorder};border-left:3px solid ${acc};border-radius:7px;padding:5px 8px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:600;color:${C.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(ph.name)}${meta}</div></td>${empty(b, days, 40)}</tr>`);
  }
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="${W}" style="width:${W}px;max-width:100%;table-layout:fixed;margin-top:18px">${sizer}<tr>${months}</tr><tr>${dates}</tr>${rows.join('')}${`<tr>${empty(0, days, 8)}</tr>`}</table>`;
}

// ---------- layout ----------
const BIO = "I'm a fractional founding designer. I help founders launch products using design thinking and Claude Code, and I carry them all the way to deployment. Before this I ran Kaleo Design for 13 years and led design at FlutterFlow, from zero to 2.3M users.";

export function layout({ preheader = '', card, origin = SITE, reason }) {
  const logo = `${SITE}/icon-192.png`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>:root{color-scheme:dark}body{margin:0;padding:0;background:${C.page}}a{color:${C.ink}}@media (max-width:620px){.px{padding-left:20px!important;padding-right:20px!important}.cp{padding:24px 20px!important}}</style></head>
<body style="margin:0;padding:0;background:${C.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page}">${esc(preheader)}&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="680" cellpadding="0" cellspacing="0" style="width:680px;max-width:100%;background:${C.panel};border:1px solid ${C.line};border-radius:12px">
<tr><td class="px" style="padding:40px 40px 0"><a href="${esc(SITE)}"><img src="${logo}" width="44" height="44" alt="Andrew Daniels" style="display:block;border:0;border-radius:11px"></a></td></tr>
<tr><td class="px" style="padding:28px 40px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.card};border:1px solid ${C.line};border-radius:12px"><tr><td class="cp" style="padding:32px">${card}</td></tr></table></td></tr>
<tr><td class="px" style="padding:28px 40px 40px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${C.line}"><tr><td style="padding-top:28px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:12px"><img src="${logo}" width="40" height="40" alt="" style="display:block;border:0;border-radius:10px"></td>
  <td>${p('Andrew Daniels', { size: 15, lh: 22, color: C.ink, weight: 600 })}${p('Founding product designer · San Antonio, TX', { size: 13, lh: 18 })}</td></tr></table>
  ${p(BIO, { size: 14, lh: 22, mt: 16 })}
  ${p(`<a href="${SITE}" style="color:${C.ink};font-weight:600;text-decoration:none">andrewdaniels.design</a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="https://www.linkedin.com/in/andrewdaniels-kd/" style="color:${C.ink};font-weight:600;text-decoration:none">LinkedIn</a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="${CAL}" style="color:${C.ink};font-weight:600;text-decoration:none">Book a call</a>`, { size: 13, lh: 18, mt: 16 })}
  ${p(esc(reason || "You're getting this because you're working with Andrew or reached out through andrewdaniels.design."), { size: 12, lh: 18, color: C.faint, mt: 16 })}
</td></tr></table></td></tr>
</table></td></tr></table></body></html>`;
}

const textFooter = `\n\n--\nAndrew Daniels · Founding product designer · San Antonio, TX\n${BIO}\n${SITE}`;
/** Andrew's personal note, set apart with a rule on the left. */
const noteBlock = (note) => note ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr><td style="border-left:2px solid ${C.strong};padding-left:16px">${p(esc(note).replace(/\n/g, '<br>'), { size: 15, lh: 24, color: C.ink })}</td></tr></table>` : '';
const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';

// ---------- templates ----------

/** Portal invite: sign-in link plus a project card with the timeline. */
export function inviteEmail({ name, clientName, project, phases = [], start, end, kickoff, url, others = [], email, note }) {
  const proj = project || clientName || 'Your project';
  const projCard = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;background:${C.inset};border:1px solid ${C.line};border-radius:12px"><tr><td style="padding:20px 16px 12px 20px">
    ${clientName && project ? eyebrow(clientName) : ''}${p(esc(proj), { size: 24, lh: 30, color: C.ink, weight: 700, mt: clientName && project ? 4 : 0 })}
    ${start && end ? p(`${phases.length ? `${phases.length} phase${phases.length > 1 ? 's' : ''} · ` : ''}${esc(fmtDay(start))} – ${esc(fmtDay(end))}`, { size: 14, lh: 20, mt: 4 }) : ''}
    ${timeline(phases, kickoff)}</td></tr></table>`;
  const card = `${heading('Client portal', `Hey ${first(name)}, your project space is ready`)}
    ${p(`I set up a portal for ${esc(clientName || proj)} so everything for ${esc(project ? `the ${project.charAt(0).toLowerCase()}${project.slice(1)}` : 'the project')} lives in one place: the timeline, our meetings, files, and what's next on both sides.`, { mt: 16 })}
    ${noteBlock(note)}
    ${projCard}
    ${p(`There's no password to remember. Tap below and you're in${email ? ` as ${esc(email)}` : ''}.`, { mt: 20 })}
    ${actions(button(url, 'Open your portal'))}
    ${others.length ? p(`${esc(others.join(' and '))} from your team ${others.length > 1 ? 'are' : 'is'} invited too.`, { size: 13, lh: 20, color: C.faint, mt: 20 }) : ''}
    ${p('This link signs you in once and works for 7 days.', { size: 13, lh: 20, color: C.faint, mt: others.length ? 4 : 20 })}`;
  const subject = `Your ${clientName || proj} portal is ready`;
  const preheader = `Timeline, meetings and files for ${proj}, all in one place.`;
  return { subject, preheader, html: layout({ preheader, card }), text: `Hey ${first(name)},\n\nI set up a portal for ${clientName || proj} with the timeline, meetings, files and what's next.\n\nOpen your portal: ${url}${textFooter}` };
}

/** Calendar helpers for a meeting: Google and Outlook links plus an .ics file. */
export function calendarLinks({ title, startISO, endISO, details = '', location = '' }) {
  const z = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const google = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${z(startISO)}/${z(endISO)}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(location)}`;
  const outlook = `https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${encodeURIComponent(title)}&startdt=${encodeURIComponent(new Date(startISO).toISOString())}&enddt=${encodeURIComponent(new Date(endISO).toISOString())}&body=${encodeURIComponent(details)}&location=${encodeURIComponent(location)}`;
  const icsEsc = (s) => String(s).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Andrew Daniels//Portal//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${z(startISO)}-${Math.random().toString(36).slice(2)}@andrewdaniels.design`, `DTSTAMP:${z(new Date().toISOString())}`,
    `DTSTART:${z(startISO)}`, `DTEND:${z(endISO)}`, `SUMMARY:${icsEsc(title)}`, `DESCRIPTION:${icsEsc(details)}`, `LOCATION:${icsEsc(location)}`,
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return { google, outlook, ics };
}

/** New meeting: when / where / who, Join and Add to calendar, with an .ics attached. */
export function meetingEmail({ title, agenda, note, startISO, endISO, timeZone = 'America/Chicago', where = 'Google Meet', joinUrl, who = [], portalUrl }) {
  const s = new Date(startISO), e = new Date(endISO);
  const day = s.toLocaleDateString('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' });
  const t = (d) => d.toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });
  const tz = s.toLocaleTimeString('en-US', { timeZone, timeZoneName: 'short' }).split(' ').pop();
  const cal = calendarLinks({ title, startISO, endISO, details: [agenda, joinUrl && `Join: ${joinUrl}`, portalUrl && `Portal: ${portalUrl}`].filter(Boolean).join('\n\n'), location: joinUrl || where });
  const mon = s.toLocaleDateString('en-US', { timeZone, month: 'short' }).toUpperCase();
  const dnum = s.toLocaleDateString('en-US', { timeZone, day: 'numeric' });
  const wk = s.toLocaleDateString('en-US', { timeZone, weekday: 'short' });
  const tile = `<table role="presentation" cellpadding="0" cellspacing="0" width="56" style="width:56px;background:${C.panel};border:1px solid ${C.line};border-radius:10px"><tr><td align="center" style="padding:7px 0 8px">
    <p style="margin:0;font-family:${FONT};font-size:11px;line-height:14px;font-weight:700;letter-spacing:.05em;color:${C.red}">${esc(mon)}</p>
    <p style="margin:1px 0 0;font-family:${FONT};font-size:24px;line-height:28px;font-weight:700;color:${C.ink}">${esc(dnum)}</p></td></tr></table>`;
  const linkLine = joinUrl
    ? `<a href="${esc(joinUrl)}" style="color:${C.ink};text-decoration:underline;text-decoration-color:${C.strong}">${esc(joinUrl.replace(/^https?:\/\//, ''))}</a>`
    : esc(where);
  const event = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;background:${C.inset};border:1px solid ${C.line};border-radius:12px"><tr>
    <td width="56" valign="top" style="padding:16px 0 16px 16px">${tile}</td>
    <td valign="middle" style="padding:16px 16px 16px 14px">
      ${p(esc(title), { size: 18, lh: 24, color: C.ink, weight: 700 })}
      ${p(`${esc(wk)} · ${esc(t(s))}–${esc(t(e))} ${esc(tz)}${joinUrl ? ` · ${esc(where)}` : ''}`, { size: 13, lh: 20, mt: 2 })}
      ${p(linkLine, { size: 13, lh: 20, mt: 2, color: C.ink, weight: 500 })}
    </td></tr></table>`;
  const card = `${eyebrow('New meeting')}<h1 style="margin:8px 0 0;font-family:${FONT};font-size:26px;line-height:32px;letter-spacing:-.01em;font-weight:700;color:${C.ink}">You're invited${who.length ? `, ${esc(who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : who[0])}` : ''}</h1>
    ${event}
    ${agenda ? p(esc(agenda), { mt: 20 }) : ''}
    ${noteBlock(note)}
    ${actions(...[joinUrl && button(joinUrl, 'Join meeting'), button(cal.google, 'Add to calendar', joinUrl ? 'secondary' : 'primary')].filter(Boolean))}
    ${p(`Add to <a href="${esc(cal.google)}" style="color:${C.soft}">Google Calendar</a> · <a href="${esc(cal.outlook)}" style="color:${C.soft}">Outlook</a> · Apple Calendar (open the attached invite.ics)`, { size: 13, lh: 20, color: C.faint, mt: 20 })}`;
  const subject = `New meeting: ${title}, ${day}`;
  const preheader = `${day} at ${t(s)} ${tz}${where ? ` on ${where}` : ''}. Add it to your calendar.`;
  return {
    subject, preheader, html: layout({ preheader, card }),
    text: `${title}\n${day}, ${t(s)}–${t(e)} ${tz}\n${where}${joinUrl ? `: ${joinUrl}` : ''}\n\n${agenda || ''}\n\nAdd to Google Calendar: ${cal.google}${textFooter}`,
    attachments: [{ filename: 'invite.ics', content: Buffer.from(cal.ics).toString('base64'), contentType: 'text/calendar' }],
  };
}

/** After a meeting: the deck with its first-slide image, and next steps. */
export function presentationEmail({ name, meetingTitle, deckTitle, clientName, deckUrl, coverUrl, portalUrl, next = [], note }) {
  const cover = coverUrl
    ? `<a href="${esc(deckUrl)}"><img src="${esc(coverUrl)}" width="536" alt="${esc(deckTitle || 'Presentation')}" style="display:block;width:100%;max-width:536px;height:auto;border:1px solid ${C.line};border-radius:10px;margin-top:20px"></a>`
    : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;background:${C.inset};border:1px solid ${C.line};border-radius:10px"><tr><td align="center" style="padding:72px 20px">${clientName ? p(esc(clientName), { size: 13, lh: 18, color: C.faint, weight: 600 }) : ''}${p(esc(deckTitle || 'Presentation'), { size: 28, lh: 34, color: C.ink, weight: 700, mt: 6 })}</td></tr></table>`;
  const card = `${meetingTitle
      ? `${heading("From today's meeting", `Thanks for the time today, ${first(name)}`)}${p(`Here's the deck we walked through in ${esc(meetingTitle)} so you can flip back through it with the team. Leave comments in the portal and I'll fold them into the next round.`, { mt: 16 })}`
      : `${heading('New presentation', `Hey ${first(name)}, here's ${deckTitle ? esc(deckTitle) : 'something new'}`)}${p(`It's up in your portal so you can go through it with the team. Leave comments there and I'll fold them into the next round.`, { mt: 16 })}`}
    ${noteBlock(note)}
    ${cover}
    ${actions(button(deckUrl, 'View presentation'), ...(portalUrl ? [button(portalUrl, 'Open portal', 'ghost')] : []))}
    ${next.length ? steps("What's next", next) : ''}`;
  const subject = meetingTitle ? `Slides from today's ${meetingTitle}` : `${deckTitle || 'A new presentation'} is ready`;
  const preheader = meetingTitle ? "Here's the deck we walked through, plus what's next." : "It's in your portal, plus what's next.";
  return { subject, preheader, html: layout({ preheader, card }), text: `${meetingTitle ? `Thanks for the time today, ${first(name)}.` : `Hey ${first(name)}, ${deckTitle || 'a new presentation'} is ready.`}\n\nView the presentation: ${deckUrl}${textFooter}` };
}

/** Website inquiry receipt: what they sent, and when they'll hear back. */
export function inquiryEmail({ name, packageName, scopeLabel, price, length, start, end, company, message, bookUrl = CAL }) {
  const card = `${heading('Inquiry received', `Thanks, ${first(name)}. I'm excited to read this.`)}
    ${p("Your inquiry came through. I read every one myself, and you'll hear back from me within 24 hours, usually sooner. Here's what you sent so you have it handy.", { mt: 16 })}
    ${details([['Package', packageName, scopeLabel], ['Estimate', price, length], ['Earliest start', start ? fmtDay(start) : 'Flexible', end ? `Wraps ${fmtDay(end).replace(/^\w+, /, '')}` : '']])}
    ${message ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr><td style="border-left:2px solid ${C.strong};padding-left:16px">${eyebrow(company ? `What ${company} is building` : "What you're building")}${p(`&ldquo;${esc(message).replace(/\n/g, '<br>')}&rdquo;`, { size: 15, lh: 24, color: C.ink, weight: 500, mt: 6 })}</td></tr></table>` : ''}
    ${steps('What happens next', [['Today', 'Your inquiry is in', "You're reading the receipt."], ['Within 24 hours', 'A personal reply from me', 'With a few questions and times to talk.'], ['This week', 'A 30-minute intro call', 'We scope the work and lock in dates.']])}
    ${actions(button(bookUrl, 'Book an intro call'))}
    ${p('Reply to this email any time. It comes straight to me.', { size: 13, lh: 20, color: C.faint, mt: 20 })}`;
  const subject = `Got it, ${first(name)}. Thanks for reaching out`;
  const preheader = "I'll get back to you within 24 hours. Here's what you sent.";
  return {
    subject, preheader, html: layout({ preheader, card, reason: "You're getting this because you sent an inquiry through andrewdaniels.design." }),
    text: `Thanks, ${first(name)}. Your inquiry came through and you'll hear back within 24 hours.\n\nPackage: ${packageName}${scopeLabel ? ` (${scopeLabel})` : ''}\nEstimate: ${price}${length ? `, ${length}` : ''}\n${message ? `\nYou wrote:\n${message}\n` : ''}${textFooter}`,
  };
}

/** Sign-in link for someone who's already on a portal team. */
export function signInEmail({ url, email }) {
  const card = `${heading('Client portal', 'Here\'s your sign-in link')}
    ${p(`Tap below to sign in${email ? ` as ${esc(email)}` : ''}. There's no password to remember.`, { mt: 16 })}
    ${actions(button(url, 'Sign in'))}
    ${p("It works once and expires in 15 minutes. If you didn't ask for it, you can ignore this email.", { size: 13, lh: 20, color: C.faint, mt: 20 })}`;
  const preheader = 'Your link to the project portal. It expires in 15 minutes.';
  return { subject: 'Your sign-in link', preheader, html: layout({ preheader, card }), text: `Sign in to the project portal: ${url}\n\nIt works once and expires in 15 minutes.${textFooter}` };
}
