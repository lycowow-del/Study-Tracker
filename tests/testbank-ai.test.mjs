// Checks for the Testbank AI extract helpers (0.47.0, phase 4.7b).
// Run: node tests/testbank-ai.test.mjs
import assert from 'node:assert/strict';
import { chunkText, buildExtractPrompt, parseExtract } from '../js/testbank-ai.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

const para = (words, tag = 'w') => Array(words).fill(tag).join(' ');

ok('chunkText keeps the calls at or below 8,000 words', () => {
  const text = [para(3000, 'a'), para(3000, 'b'), para(3000, 'c')].join('\n\n');
  const chunks = chunkText(text);
  assert.equal(chunks.length, 2);
  assert.ok(chunks.every(c => c.split(/\s+/).length <= 8000));
  assert.match(chunks[0], /a/); assert.match(chunks[1], /c/);
});
ok('chunkText cuts one paragraph that is bigger than one call', () => {
  const chunks = chunkText(para(9000, 'x'));
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].split(/\s+/).length, 8000);
  assert.equal(chunks[1].split(/\s+/).length, 1000);
});
ok('chunkText drops blank text', () => {
  assert.deepEqual(chunkText('  \n\n '), []);
});
ok('the prompt names the part, the limit, the subject and the text', () => {
  const p = buildExtractPrompt({ chunk: '1. What is cash?', index: 2, total: 3, subject: 'FAR' });
  assert.match(p, /part 2 of 3/i);
  assert.match(p, /at most 40 questions/);
  assert.match(p, /subject FAR/);
  assert.match(p, /1\. What is cash\?/);
  assert.match(p, /"questions"/);
});
ok('parseExtract reads a plain JSON array', () => {
  const r = parseExtract('[{"stem":"What is cash?","choices":["Land","Cash"],"answer":"B"}]');
  assert.equal(r.ok, true);
  const q = r.questions[0];
  assert.equal(q.type, 'mcq');
  assert.equal(q.choices[1].key, 'B');
  assert.equal(q.answerKey, 'B');
  assert.equal(q.answerText, 'Cash');
  assert.equal(q.aiAnswer, false);
});
ok('parseExtract reads the questions object and a code fence', () => {
  const r = parseExtract('```json\n{"questions":[{"stem":"Define cash.","answer":"Money."}]}\n```');
  assert.equal(r.ok, true);
  assert.equal(r.questions[0].type, 'identification');
  assert.equal(r.questions[0].answerText, 'Money.');
});
ok('parseExtract keeps the aiAnswer flag and the explanation', () => {
  const r = parseExtract('{"questions":[{"stem":"Q?","choices":[{"key":"A","text":"True"},{"key":"B","text":"False"}],"answer":"A","aiAnswer":true,"explanation":"Because."}]}');
  const q = r.questions[0];
  assert.equal(q.type, 'truefalse');
  assert.equal(q.aiAnswer, true);
  assert.equal(q.explanation, 'Because.');
});
ok('parseExtract accepts a full answer text', () => {
  const r = parseExtract('{"questions":[{"stem":"Pick.","choices":[{"key":"A","text":"Land"},{"key":"B","text":"Cash"}],"answer":"Cash"}]}');
  assert.equal(r.questions[0].answerKey, 'B');
});
ok('parseExtract refuses prose and saves nothing', () => {
  const r = parseExtract('I could not read this file.');
  assert.equal(r.ok, false);
  assert.equal(r.questions.length, 0);
  assert.match(r.error, /did not return question JSON/);
});
ok('parseExtract drops an item with no stem', () => {
  const r = parseExtract('{"questions":[{"answer":"B"},{"stem":"Real question","answer":"A"}]}');
  assert.equal(r.questions.length, 1);
});
ok('an empty questions list is a valid answer', () => {
  const r = parseExtract('{"questions":[]}');
  assert.equal(r.ok, true);
  assert.equal(r.questions.length, 0);
});
console.log(n + ' checks passed');
