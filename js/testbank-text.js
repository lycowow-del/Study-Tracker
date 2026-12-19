// Pure helpers for the Testbank: split test text into questions, read choices and answer keys,
// and hash a stem so the same question cannot enter the bank twice.
// No DOM and no IndexedDB, so Node tests can use them.
export const MAX_WORDS_PER_CALL = 8000;
export const MAX_QUESTIONS_PER_CALL = 40;
export const LETTERS = 'ABCDEFGH';

export const normText = s => String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
export const wordCount = s => (normText(s).match(/\S+/g) || []).length;

// A short, stable hash of the stem. Case, spacing and punctuation do not change it,
// so the same question from two files is one question.
export function stemHash(stem) {
  const s = normText(stem).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// "1." "12)" "Q3:" "Question 4." start a question. The space after the mark is required,
// so "2020." and "1.5" never match.
const NUMBER_LINE = /^(?:q(?:uestion)?\s*)?(\d{1,3})\s*[.):\-–]\s+(.*)$/i;
const CHOICE_LINE = /^\(?([A-Ha-h])[.)\]:]\s*(.*)$/;
const ANSWER_LINE = /^(?:answer|ans|correct answer|answer key|key)\s*[:\-–]\s*(.*)$/i;
const EXPLAIN_LINE = /^(?:explanation|explain|why|reason|rationale)\s*[:\-–]\s*(.*)$/i;
const TRUE_FALSE = /^(true|false|t|f)[.]?$/i;

// Text becomes blocks: {no, lines}. A blank line is kept, because it can end a block.
export function splitNumbered(text) {
  const blocks = [];
  let cur = null;
  for (const raw of normText(text).split('\n')) {
    const line = raw.replace(/[ \t]+/g, ' ').trim();
    if (!line) { if (cur) cur.lines.push(''); continue; }
    const m = line.match(NUMBER_LINE);
    if (m) {
      cur = { no: Number(m[1]), lines: [m[2].trim()].filter(Boolean) };
      blocks.push(cur);
      continue;
    }
    if (!cur) { cur = { no: 0, lines: [] }; blocks.push(cur); }
    cur.lines.push(line);
  }
  // Text before the first number (an exam title, a heading) is not a question. A file with no
  // numbers at all returns no blocks, and questionsFromText then splits on blank lines.
  return blocks.filter(b => b.no > 0 && b.lines.some(l => l.trim()));
}

// A file with no question numbers: split on blank lines. The screen warns about the order.
export function splitParagraphs(text) {
  return normText(text).split(/\n\s*\n/).map((part, i) => ({
    no: i + 1,
    lines: part.split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean)
  })).filter(b => b.lines.length);
}

// "A. text B. text C. text" on one line, when at least two marks start at A.
export function inlineChoices(text) {
  const s = normText(text).replace(/\s+/g, ' ');
  const marks = [];
  const re = /(\(?[A-Ha-h][.)\]:])\s+/g;
  let m;
  while ((m = re.exec(s))) marks.push({ at: m.index, end: re.lastIndex, key: m[1].replace(/[^A-Ha-h]/g, '').toUpperCase() });
  if (marks.length < 2) return null;
  const keys = marks.map(x => x.key);
  if (keys[0] !== 'A') return null;
  for (let i = 1; i < keys.length; i++) if (keys[i] !== LETTERS[i]) return null;
  const before = s.slice(0, marks[0].at).trim();
  const choices = marks.map((x, i) => ({ key: x.key, text: s.slice(x.end, i + 1 < marks.length ? marks[i + 1].at : s.length).trim() }));
  if (choices.some(c => !c.text)) return null;
  return { stem: before, choices };
}

// One choice per line: "A. text". A line without a letter continues the choice above it.
export function parseChoices(text) {
  const out = [];
  for (const raw of normText(text).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^\(?([A-Ha-h])[.)\]:]\s*(.+)$/);
    if (m) out.push({ key: m[1].toUpperCase(), text: m[2].trim() });
    else if (out.length) out[out.length - 1] = { ...out[out.length - 1], text: (out[out.length - 1].text + ' ' + line).trim() };
    else out.push({ key: LETTERS[0], text: line });
  }
  return out.map((c, i) => ({ key: c.key || LETTERS[i], text: c.text }));
}

export const typeOfChoices = choices => {
  const list = Array.isArray(choices) ? choices : [];
  if (list.length >= 2 && list.every(c => TRUE_FALSE.test(String(c.text || '').trim()))) return 'truefalse';
  return list.length >= 2 ? 'mcq' : 'identification';
};

// One block becomes one draft question. Nothing is written to the bank here.
export function parseBlock(block) {
  const lines = Array.isArray(block && block.lines) ? block.lines : [];
  const stemLines = [], choices = [], explanation = [];
  let answerRaw = '', mode = 'stem';
  for (const line of lines) {
    if (!line) { if (mode === 'stem') stemLines.push(''); continue; }
    const a = line.match(ANSWER_LINE);
    if (a) { answerRaw = a[1].trim(); mode = 'answer'; continue; }
    const e = line.match(EXPLAIN_LINE);
    if (e) { explanation.push(e[1].trim()); mode = 'explain'; continue; }
    const c = line.match(CHOICE_LINE);
    if (c && mode !== 'explain') {
      const key = c[1].toUpperCase(), want = LETTERS[choices.length];
      if (key === want) { choices.push({ key, text: c[2].trim() }); mode = 'choice'; continue; }
    }
    if (mode === 'choice' && choices.length) { choices[choices.length - 1].text = (choices[choices.length - 1].text + ' ' + line).trim(); continue; }
    if (mode === 'explain') { explanation.push(line); continue; }
    if (mode === 'answer') { answerRaw = (answerRaw + ' ' + line).trim(); continue; }
    stemLines.push(line);
  }

  let stem = stemLines.join(' ').replace(/\s+/g, ' ').trim();
  if (!choices.length) {
    const split = inlineChoices(stem);
    if (split) { stem = split.stem; choices.push(...split.choices); }
  }

  let answerKey = '', answerText = '';
  if (answerRaw) {
    const letter = (answerRaw.match(/^\(?([A-Ha-h])(?:[.)\]:]|\s|$)/) || [])[1];
    if (letter && choices.some(c => c.key === letter.toUpperCase())) answerKey = letter.toUpperCase();
    if (!answerKey && choices.length) {
      const hit = choices.find(c => c.text.toLowerCase() === answerRaw.replace(/[.]+$/, '').toLowerCase());
      if (hit) answerKey = hit.key;
    }
    if (!answerKey) answerText = answerRaw;
    if (answerKey) answerText = (choices.find(c => c.key === answerKey) || {}).text || '';
  }
  const type = typeOfChoices(choices);
  const warnings = [];
  if (!stem) warnings.push('No question text.');
  if (choices.length && !answerKey) warnings.push('No answer key in the file.');
  if (!choices.length && !answerText) warnings.push('No answer in the file.');
  return { no: Number(block && block.no) || 0, type, stem, choices, answerKey, answerText, explanation: explanation.join(' ').replace(/\s+/g, ' ').trim(), hash: stemHash(stem), warnings };
}

// The text as drafts plus the numbers the review screen shows before anything is saved.
export function questionsFromText(text, opts = {}) {
  const numbered = splitNumbered(text);
  const fallback = numbered.length === 0;
  const blocks = fallback ? splitParagraphs(text) : numbered;
  const questions = blocks.map(parseBlock).filter(q => q.stem);
  const words = wordCount(text);
  return {
    questions,
    stats: {
      words,
      count: questions.length,
      calls: Math.max(1, Math.ceil(words / MAX_WORDS_PER_CALL)),
      numbersFound: !fallback,
      minQuestions: opts.minQuestions || 0
    }
  };
}

// Duplicates are shown and start unticked. An edited stem gets a fresh hash on accept.
export function markDuplicates(list, existing = []) {
  const seen = new Set(Array.isArray(existing) ? existing : [...existing]);
  return (Array.isArray(list) ? list : []).map(q => {
    const hash = stemHash(q.stem);
    const dup = seen.has(hash);
    seen.add(hash);
    return { ...q, hash, dup };
  });
}

export function topicCounts(questions) {
  const out = new Map();
  for (const q of Array.isArray(questions) ? questions : []) for (const id of q.topicIds || []) out.set(id, (out.get(id) || 0) + 1);
  return out;
}
