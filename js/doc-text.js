// Pure helpers for the in-app document reader and the AI compare step.
// No DOM and no IndexedDB, so Node tests can use them.
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_ANSWER_WORDS = 900;
export const MAX_PASSAGE_WORDS = 5000;
export const MAX_PASSAGES = 40;
export const MIN_PASSAGE_CHARS = 25;
export const CHUNK_WORDS = 90;

export function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / (1024 * 1024)).toFixed(1) + ' MB';
}

export const wordCount = s => (String(s || '').trim().match(/\S+/g) || []).length;

// A browser can read a PDF and a DOCX. The old binary .doc format cannot be read here.
export const fileKind = name => {
  const n = String(name || '').trim();
  if (/\.pdf$/i.test(n)) return 'pdf';
  if (/\.docx$/i.test(n)) return 'docx';
  return 'other';
};

export function checkFile(name, size) {
  const n = String(name || '').trim(), s = Number(size) || 0;
  if (!n) return { ok: false, kind: 'other', msg: 'Choose a file first.' };
  const kind = fileKind(n);
  if (kind === 'other') return { ok: false, kind, msg: 'Only PDF and DOCX files open here. Open a .doc or other type in the desktop app.' };
  if (s <= 0) return { ok: false, kind, msg: 'This file is empty or cannot be read.' };
  if (s > MAX_FILE_BYTES) return { ok: false, kind, msg: `This file is ${fmtSize(s)}. The limit is ${fmtSize(MAX_FILE_BYTES)}.` };
  return { ok: true, kind, msg: '' };
}

// Lines become even, pickable passages: about 90 words each. A blank line always starts a new one.
export function chunkLines(lines, maxWords = CHUNK_WORDS) {
  const out = [];
  let buf = [], count = 0;
  const push = () => {
    const text = buf.join(' ').replace(/\s+/g, ' ').trim();
    if (text.length >= MIN_PASSAGE_CHARS) out.push(text);
    buf = []; count = 0;
  };
  for (const raw of Array.isArray(lines) ? lines : []) {
    const line = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!line) { if (buf.length) push(); continue; }
    const n = wordCount(line);
    if (buf.length && count + n > maxWords) push();
    buf.push(line); count += n;
  }
  if (buf.length) push();
  return out;
}

// pages: [{page, lines}]. A passage id never changes for the same document text, so a pick stays.
export function passagesFromPages(pages) {
  const out = [];
  for (const p of Array.isArray(pages) ? pages : []) {
    const num = Number(p && p.page) || 0;
    const lines = Array.isArray(p && p.lines) ? p.lines : String((p && p.text) || '').split(/\r?\n/);
    chunkLines(lines).forEach((text, i) => out.push({ id: `${num}:${i}`, page: num, label: '', text }));
  }
  return out;
}

export const selectPassages = (all, ids) => {
  const set = new Set(Array.isArray(ids) ? ids : []);
  return (Array.isArray(all) ? all : []).filter(p => set.has(p.id));
};

// Keep the payload small enough to send. Passages are kept in reading order.
export function limitPassages(list, maxWords = MAX_PASSAGE_WORDS, maxCount = MAX_PASSAGES) {
  const kept = [], dropped = [];
  let words = 0;
  for (const p of Array.isArray(list) ? list : []) {
    const w = wordCount(p.text);
    if (kept.length >= maxCount || words + w > maxWords) { dropped.push(p); continue; }
    kept.push(p); words += w;
  }
  return { kept, dropped, words };
}

const trimAnswer = (text, maxWords = MAX_ANSWER_WORDS) => {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(' ');
  return words.slice(0, maxWords).join(' ') + ' [cut]';
};

export function buildComparePrompt({ subject = '', topic = '', answer = '', passages = [] }) {
  const notes = (Array.isArray(passages) ? passages : [])
    .map(p => `[${p.page ? 'page ' + p.page : 'notes'}${p.label ? ' · ' + p.label : ''}] ${String(p.text || '').replace(/\s+/g, ' ').trim()}`)
    .join('\n\n');
  return [
    'You are checking a student\'s active-recall answer against the student\'s own notes. Be brief and exact.',
    `Subject: ${subject || '(not given)'}. Topic: ${topic || '(not given)'}.`,
    '',
    'STUDENT ANSWER',
    '"""',
    trimAnswer(answer),
    '"""',
    '',
    'NOTES PASSAGES CHOSEN BY THE STUDENT',
    notes,
    '',
    'Reply with JSON only, no markdown, in this shape:',
    '{"supported":["short point + page"],"missing":["short point + page"],"wrong":["short point + page"]}',
    'Rules: 3 to 6 short items in each list. Use only the notes above. If a list is empty, use [].',
    'supported = points the answer got right. missing = key points from the notes the answer left out.',
    'wrong = claims in the answer that the notes do not support. Add the page number when the passage has one.'
  ].join('\n');
}

const cleanList = v => (Array.isArray(v) ? v : [])
  .map(x => (typeof x === 'string' ? x : x && (x.point || x.text || '')).toString().replace(/\s+/g, ' ').trim())
  .filter(Boolean).slice(0, 8);

// Gemini is asked for JSON, but a model can still answer with prose or a code fence.
export function parseCompare(raw) {
  const text = String(raw || '').trim();
  const body = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = body.indexOf('{'), end = body.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const o = JSON.parse(body.slice(start, end + 1));
      return { ok: true, supported: cleanList(o.supported), missing: cleanList(o.missing), wrong: cleanList(o.wrong), raw: text };
    } catch (e) { /* fall through to plain text */ }
  }
  return { ok: false, supported: [], missing: [], wrong: [], raw: text };
}

// One line for the list: "p. 12 · Receivables".
export const refText = ref => [ref && ref.page ? `p. ${ref.page}` : '', (ref && ref.label) || ''].filter(Boolean).join(' · ');
export const refsText = refs => (Array.isArray(refs) ? refs : []).map(refText).filter(Boolean).join('; ');
