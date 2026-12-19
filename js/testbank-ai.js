// Pure helpers for the Testbank AI extract: split the text into calls, build the prompt, and
// read the JSON back. No DOM, no network and no IndexedDB, so Node tests can use them.
import { MAX_WORDS_PER_CALL, MAX_QUESTIONS_PER_CALL, LETTERS, normText, wordCount, stemHash, typeOfChoices, parseChoices } from './testbank-text.js';

const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

// Paragraphs become calls of at most 8,000 words. A paragraph bigger than one call is cut by words.
export function chunkText(text, maxWords = MAX_WORDS_PER_CALL) {
  const chunks = [];
  let buf = [], words = 0;
  const push = () => { if (buf.length) { chunks.push(buf.join('\n\n')); buf = []; words = 0; } };
  for (const part of normText(text).split(/\n\s*\n/)) {
    const w = wordCount(part);
    if (!w) continue;
    if (w > maxWords && !buf.length) {
      const wordsOnly = part.split(/\s+/);
      for (let i = 0; i < wordsOnly.length; i += maxWords) chunks.push(wordsOnly.slice(i, i + maxWords).join(' '));
      continue;
    }
    if (words + w > maxWords) push();
    buf.push(part.trim()); words += w;
  }
  push();
  return chunks;
}

// The prompt asks for one shape only, with the answers the file has. A missing answer is the
// model's own, and it must say so, so the review screen can ask you to check it.
export function buildExtractPrompt({ chunk = '', index = 1, total = 1, subject = '' } = {}) {
  return [
    'You extract practice test questions from a student\'s test file for the subject ' + (subject || '(not given)') + '.',
    'Reply with JSON only, no markdown, in this shape:',
    '{"questions":[{"stem":"...","choices":[{"key":"A","text":"..."}],"answer":"B","explanation":"...","aiAnswer":false}]}',
    'Rules:',
    `- This is part ${index} of ${total}. Return at most ${MAX_QUESTIONS_PER_CALL} questions, in the order they appear.`,
    '- Copy the question text and the choices as they are. Do not add, merge or reorder questions.',
    '- Use the answer in the file. If this part has no answer for a question, add your own and set "aiAnswer": true.',
    '- Use no choices for an identification question. Use the choices A. True and B. False for a true/false question.',
    '- Drop page headers, footers, page numbers and instructions that are not questions.',
    '- If this part has no questions, return {"questions":[]}.',
    '',
    'TEXT',
    '"""',
    String(chunk || '').trim(),
    '"""'
  ].join('\n');
}

function normalizeChoices(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list.map((c, i) => {
    if (typeof c === 'string') return { key: LETTERS[i], text: clean(c) };
    const key = clean(c && (c.key || c.letter || c.label)).toUpperCase().replace(/[^A-H]/g, '').slice(0, 1);
    return { key: key || LETTERS[i], text: clean(c && (c.text || c.value || c.choice)) };
  }).filter(c => c.text);
}

function normalize(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const stem = clean(o.stem || o.question || o.text);
  const choices = normalizeChoices(o.choices || o.options);
  const given = clean(o.answerKey || o.answer || o.correctAnswer || o.correct_answer);
  let answerKey = '', answerText = '';
  const letter = (given.match(/^\(?([A-Ha-h])(?:[.)\]:]|\s|$)/) || [])[1];
  if (letter && choices.some(c => c.key === letter.toUpperCase())) answerKey = letter.toUpperCase();
  if (!answerKey && !choices.length) answerText = given;
  if (!answerKey && choices.length && given) {
    const hit = choices.find(c => c.text.toLowerCase() === given.replace(/[.]+$/, '').toLowerCase());
    if (hit) answerKey = hit.key; else answerText = given;
  }
  if (answerKey) answerText = (choices.find(c => c.key === answerKey) || {}).text || '';
  const type = typeOfChoices(choices);
  const warnings = [];
  if (!stem) warnings.push('No question text.');
  if (!answerKey && !answerText) warnings.push('No answer. Add one before you accept.');
  return {
    no: 0, type, stem, choices, answerKey, answerText,
    explanation: clean(o.explanation || o.reason || o.rationale),
    aiAnswer: !!o.aiAnswer,
    hash: stemHash(stem),
    warnings
  };
}

// Gemini usually obeys the shape, but a model can answer with prose or a code fence.
export function parseExtract(raw) {
  const text = String(raw == null ? '' : raw).trim();
  const body = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  let data = null;
  const start = body.search(/[[{]/), end = Math.max(body.lastIndexOf(']'), body.lastIndexOf('}'));
  if (start >= 0 && end > start) {
    try { data = JSON.parse(body.slice(start, end + 1)); } catch (e) { data = null; }
  }
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.questions) ? data.questions : null);
  if (!list) return { ok: false, questions: [], error: 'Gemini did not return question JSON. Nothing was saved.' };
  return { ok: true, questions: list.map(normalize).filter(q => q.stem), error: '' };
}

// Edit the choices box of an AI question with the same parser as a local one.
export const choicesFromText = text => parseChoices(text);
