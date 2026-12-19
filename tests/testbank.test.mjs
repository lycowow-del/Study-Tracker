// Checks for the Testbank pure helpers and the schema/version wiring (0.46.0, phase 4.7a).
// Run: node tests/testbank.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  splitNumbered, splitParagraphs, parseBlock, parseChoices, inlineChoices, typeOfChoices,
  questionsFromText, markDuplicates, stemHash, wordCount, topicCounts
} from '../js/testbank-text.js';
import { DATA_STORES } from '../js/backup.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

const SAMPLE = `1. Which item is a current asset?
A. Land
B. Cash
C. Equipment
D. Patent
Answer: B
Explanation: Cash is a current asset.

2. True or false: A liability is a present obligation.
A. True
B. False
Answer: A

Q3: Define working capital.
Answer: Current assets less current liabilities.
`;

ok('splitNumbered finds numbered questions and keeps the text', () => {
  const b = splitNumbered(SAMPLE);
  assert.equal(b.length, 3);
  assert.equal(b[0].no, 1); assert.equal(b[2].no, 3);
  assert.match(b[0].lines[0], /current asset/);
});
ok('splitNumbered ignores numbers that are not question numbers', () => {
  const b = splitNumbered('In 2020. the rate was 1.5 percent.\n1. A real question.');
  assert.equal(b.length, 1); assert.equal(b[0].no, 1);
});
ok('parseBlock reads choices, the answer letter and the explanation', () => {
  const q = parseBlock(splitNumbered(SAMPLE)[0]);
  assert.equal(q.type, 'mcq');
  assert.equal(q.choices.length, 4);
  assert.equal(q.answerKey, 'B');
  assert.equal(q.answerText, 'Cash');
  assert.match(q.explanation, /current asset/);
  assert.equal(q.warnings.length, 0);
});
ok('parseBlock marks a true/false question', () => {
  const q = parseBlock(splitNumbered(SAMPLE)[1]);
  assert.equal(q.type, 'truefalse');
  assert.equal(q.answerKey, 'A');
});
ok('parseBlock reads an identification answer as text', () => {
  const q = parseBlock(splitNumbered(SAMPLE)[2]);
  assert.equal(q.type, 'identification');
  assert.equal(q.answerText, 'Current assets less current liabilities.');
});
ok('choices on one line are split', () => {
  const q = parseBlock({ no: 1, lines: ['Which is cash? A. Land B. Cash C. Stock', 'Answer: B'] });
  assert.equal(q.choices.length, 3);
  assert.equal(q.choices[1].text, 'Cash');
  assert.equal(q.stem, 'Which is cash?');
});
ok('a full answer text matches its choice', () => {
  const q = parseBlock({ no: 1, lines: ['Pick one.', 'A. Land', 'B. Cash', 'Answer: Cash'] });
  assert.equal(q.answerKey, 'B');
});
ok('a question with no answer gets a warning', () => {
  const q = parseBlock({ no: 1, lines: ['Pick one.', 'A. Land', 'B. Cash'] });
  assert.equal(q.answerKey, '');
  assert.ok(q.warnings.some(w => /answer/i.test(w)));
});
ok('inlineChoices needs two marks that start at A', () => {
  assert.equal(inlineChoices('B. one C. two'), null);
  assert.equal(inlineChoices('Question? A. one B. two').choices.length, 2);
});
ok('parseChoices reads one choice per line and continues a wrapped line', () => {
  const c = parseChoices('A. one\nB. two\nand more');
  assert.equal(c.length, 2);
  assert.equal(c[1].text, 'two and more');
});
ok('typeOfChoices covers all three types', () => {
  assert.equal(typeOfChoices([{ key: 'A', text: 'True' }, { key: 'B', text: 'False' }]), 'truefalse');
  assert.equal(typeOfChoices([{ key: 'A', text: '1' }, { key: 'B', text: '2' }]), 'mcq');
  assert.equal(typeOfChoices([]), 'identification');
});
ok('questionsFromText reports words, questions and planned calls', () => {
  const r = questionsFromText(SAMPLE);
  assert.equal(r.questions.length, 3);
  assert.equal(r.stats.count, 3);
  assert.ok(r.stats.words > 20);
  assert.equal(r.stats.calls, 1);
  assert.equal(r.stats.numbersFound, true);
});
ok('a file with no numbers falls back to blank-line blocks and says so', () => {
  const r = questionsFromText('Which is cash?\nA. Land\nB. Cash\n\nWhich is debt?\nA. Loan\nB. Cash');
  assert.equal(r.stats.numbersFound, false);
  assert.equal(r.questions.length, 2);
  assert.equal(splitParagraphs('a\n\nb').length, 2);
});
ok('stemHash ignores case, spacing and punctuation', () => {
  assert.equal(stemHash('What is cash?'), stemHash('  what is   CASH '));
  assert.notEqual(stemHash('What is cash?'), stemHash('What is land?'));
});
ok('markDuplicates flags a bank question and a repeat in the same file', () => {
  const list = [{ stem: 'Same question' }, { stem: 'New question' }, { stem: 'Same  question!' }];
  const out = markDuplicates(list, [stemHash('same question')]);
  assert.deepEqual(out.map(q => q.dup), [true, false, true]);
});
ok('topicCounts counts one question per topic', () => {
  const c = topicCounts([{ topicIds: ['a'] }, { topicIds: ['a'] }, { topicIds: ['b'] }, { topicIds: [] }]);
  assert.equal(c.get('a'), 2); assert.equal(c.get('b'), 1); assert.equal(c.size, 2);
});
ok('wordCount counts words', () => assert.equal(wordCount(' one  two\nthree '), 3));

const root = new URL('../', import.meta.url);
ok('schema 11 adds the three testbank stores', () => {
  const src = readFileSync(new URL('js/db.js', root), 'utf8');
  assert.match(src, /VERSION = 11/);
  for (const s of ['testfiles', 'questions', 'quizRuns']) assert.match(src, new RegExp(`'${s}'`));
});
ok('questions and quiz runs are in the backup, test files are not', () => {
  assert.ok(DATA_STORES.includes('questions'));
  assert.ok(DATA_STORES.includes('quizRuns'));
  assert.ok(!DATA_STORES.includes('testfiles'));
});
ok('the app version matches the service worker version', () => {
  const v = readFileSync(new URL('js/version.js', root), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
  const sw = readFileSync(new URL('sw.js', root), 'utf8').match(/VERSION = '([^']+)'/)[1];
  assert.equal(v, sw);
  assert.equal(v, '0.50.0');
});
console.log(n + ' checks passed');
