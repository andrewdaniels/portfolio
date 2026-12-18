// Meeting notes -> a short summary and a list of action items.
//
// With ANTHROPIC_API_KEY set, Claude reads the notes (dictation, a transcript or an AI note-taker's summary)
// and writes both. Without it, a plain parser keeps the notes as the summary and picks out lines that read
// like tasks ("Action items" / "Next steps" sections, checkboxes, "I'll…", "<name> will…", "need to…").
import Anthropic from '@anthropic-ai/sdk';
import { env, esc } from './esign.mjs';

const MAX_IN = 60000;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'decisions', 'actions'],
  properties: {
    summary: { type: 'array', items: { type: 'string' }, description: '2 to 6 short bullet points: what was discussed and where things landed.' },
    decisions: { type: 'array', items: { type: 'string' }, description: 'Decisions made, if any. Empty when none.' },
    actions: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['text', 'owner', 'due'],
        properties: {
          text: { type: 'string', description: 'The task, starting with a verb, under 120 characters.' },
          owner: { type: 'string', enum: ['andrew', 'client'] },
          due: { type: 'string', description: 'YYYY-MM-DD if the notes give or imply a date, otherwise an empty string.' },
        },
      },
    },
  },
};

const SYSTEM = `You turn meeting notes for a design studio into a clean recap. The studio is Andrew Daniels (a product designer); everyone else is the client.
The notes may be raw dictation, a transcript or another tool's summary. Write plainly, in the past tense, for the client to read later. Never invent facts, names or dates.
Action items are concrete follow-ups someone committed to. Owner "andrew" when Andrew (or "I"/"me" in Andrew's own dictation) will do it, otherwise "client".
Resolve relative dates ("next Friday", "end of week") against the meeting date you are given.`;

export async function digestNotes(text, { date = '', title = '', client = '' } = {}) {
  const notes = String(text || '').trim().slice(0, MAX_IN);
  if (!notes) throw new Error('Paste some notes first.');
  const key = env('ANTHROPIC_API_KEY');
  if (!key) return { ...plainDigest(notes, date), engine: 'basic' };

  const anthropic = new Anthropic({ apiKey: key, timeout: 25_000, maxRetries: 1 });
  let res;
  try {
    res = await anthropic.beta.messages.create({
    model: env('PORTAL_NOTES_MODEL', 'claude-opus-5-5'),
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: `Meeting: ${title || 'Untitled'}\nClient: ${client || 'unknown'}\nMeeting date: ${date || 'unknown'}\n\n<notes>\n${notes}\n</notes>` }],
    });
  } catch (err) {
    // Keep the tool working if the API is down or the key is wrong: fall back to the basic reader.
    console.error('digest: Claude request failed', err?.status, err?.message);
    return { ...plainDigest(notes, date), engine: 'basic' };
  }
  if (res.stop_reason === 'refusal') return { ...plainDigest(notes, date), engine: 'basic' };
  const out = res.content.find((b) => b.type === 'text');
  let data;
  try { data = JSON.parse(out?.text || ''); } catch { return { ...plainDigest(notes, date), engine: 'basic' }; }
  const li = (xs) => xs.filter(Boolean).map((s) => `<li>${esc(s)}</li>`).join('');
  const html = [
    data.summary?.length ? `<ul>${li(data.summary)}</ul>` : '',
    data.decisions?.length ? `<h4>Decisions</h4><ul>${li(data.decisions)}</ul>` : '',
  ].join('');
  return { summary: html, actions: cleanActions(data.actions), engine: 'claude' };
}

const cleanActions = (list) => (Array.isArray(list) ? list : []).slice(0, 40).map((a) => ({
  text: String(a.text || '').trim().slice(0, 400),
  owner: a.owner === 'andrew' ? 'andrew' : 'client',
  due: /^\d{4}-\d{2}-\d{2}$/.test(a.due || '') ? a.due : '',
})).filter((a) => a.text);

// ---------- no-key fallback ----------
const HEAD = /^(?:#+\s*)?(?:\*\*)?\s*(action items?|next steps?|to-?dos?|follow[- ]?ups?|tasks?)\s*:?\s*(?:\*\*)?\s*$/i;
const ANY_HEAD = /^(?:#+\s+\S|\*\*[^*]+\*\*\s*:?\s*$|[A-Z][\w &/-]{1,40}:\s*$)/;
const BULLET = /^\s*(?:[-*•–]|\d+[.)]|\[[ xX]?\])\s+/;
const TASKY = /^(?:todo|action|follow[- ]?up)\s*[:\-]\s*|\b(?:i['’]ll|i will|i need to|we['’]ll|we will|will send|will share|to send|needs? to|should|follow up|by (?:mon|tue|wed|thu|fri|sat|sun|next|end|eow|eod|tomorrow))\b/i;

function plainDigest(notes, date) {
  const lines = notes.split(/\r?\n/);
  const picked = [];
  let inSection = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (HEAD.test(line)) { inSection = true; continue; }
    if (inSection && ANY_HEAD.test(line) && !BULLET.test(line)) inSection = false;
    const body = line.replace(BULLET, '').replace(/^(?:todo|action|follow[- ]?up)\s*[:\-]\s*/i, '').trim();
    if (inSection) { if (body) picked.push(body); continue; }
    // Dictation comes as long paragraphs: look at each sentence on its own.
    for (const sent of body.split(/(?<=[.!?])\s+(?=[A-Z"'])/)) {
      const t = sent.trim().replace(/[.!]+$/, '');
      if (TASKY.test(t) && t.length < 240) picked.push(t);
    }
  }
  const seen = new Set();
  const actions = picked.filter((t) => !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())).map((t) => ({
    text: t.replace(/^\*\*|\*\*$/g, ''),
    owner: /^(?:andrew\b|i\b|i['’]ll\b|me\b)|\bandrew (?:will|to)\b/i.test(t) ? 'andrew' : 'client',
    due: dueFrom(t, date),
  }));
  const html = notes.split(/\n{2,}/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
  return { summary: html, actions: cleanActions(actions) };
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
function dueFrom(t, date) {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00Z') : null;
  const iso = t.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  if (!base) return '';
  const plus = (n) => new Date(base.getTime() + n * 864e5).toISOString().slice(0, 10);
  if (/\btomorrow\b/i.test(t)) return plus(1);
  if (/\b(?:end of (?:the )?week|eow)\b/i.test(t)) return plus((5 - base.getUTCDay() + 7) % 7 || 7);
  const wd = t.match(/\b(?:by|on|before|next)\s+(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/i);
  if (wd) { const i = WEEKDAYS.indexOf(wd[1].toLowerCase()); return plus(((i - base.getUTCDay() + 7) % 7) || 7); }
  return '';
}
