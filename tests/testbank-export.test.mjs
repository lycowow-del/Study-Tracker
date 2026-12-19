// Checks for the standalone quiz HTML export (0.50.0, phase 4.7d).
// Run: node tests/testbank-export.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildExportModel, buildQuizHtml } from '../js/testbank-export.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

const Q = (id, patch = {}) => ({
  id, type: 'mcq', stem: 'Stem ' + id,
  choices: [{ key: 'A', text: 'Alpha' }, { key: 'B', text: 'Beta' }, { key: 'C', text: 'Gamma' }, { key: 'D', text: 'Delta' }],
  answerKey: 'B', answerText: 'Beta', explanation: 'A x why. B ok why.', topicIds: ['t1'], ...patch
});
const TOPICS = [{ id: 't1', code: 'FAR-110', name: 'Cash and receivables' }, { id: 't2', code: 'FAR-120', name: 'Inventory' }];

ok('model orders by topic, numbers the items and keeps the answer letter', () => {
  const m = buildExportModel({
    title: 'FAR drill', subject: 'FAR', topics: TOPICS, now: new Date('2026-12-14T10:00:00Z'),
    items: [Q('b', { topicIds: ['t2'] }), Q('a', { topicIds: ['t1'] })]
  });
  assert.equal(m.title, 'FAR drill');
  assert.equal(m.meta, '2 questions · built 2026-12-14');
  assert.deepEqual(m.items.map(x => x.id), ['a', 'b']);
  assert.deepEqual(m.items.map(x => x.n), [1, 2]);
  assert.equal(m.items[0].a, 'B');
  assert.deepEqual(m.items[0].o, ['Alpha', 'Beta', 'Gamma', 'Delta']);
  assert.deepEqual(m.topics.map(t => t.id), ['t1', 't2']);
  assert.equal(m.coverage, 'FAR-110 · FAR-120');
  assert.equal(m.dropped, 0);
});

ok('a shuffled choice order gets the right letter', () => {
  const m = buildExportModel({ subject: 'FAR', topics: TOPICS, items: [
    Q('a', { choices: [{ key: 'B', text: 'Beta' }, { key: 'A', text: 'Alpha' }], answerKey: 'B' })
  ] });
  assert.equal(m.items[0].a, 'A');
  assert.deepEqual(m.items[0].o, ['Beta', 'Alpha']);
});

ok('an answer found by its text still works', () => {
  const m = buildExportModel({ subject: 'FAR', topics: TOPICS, items: [Q('a', { answerKey: '', answerText: 'Gamma' })] });
  assert.equal(m.items[0].a, 'C');
});

ok('true or false keeps two choices', () => {
  const m = buildExportModel({ subject: 'FAR', topics: TOPICS, items: [
    Q('a', { type: 'truefalse', choices: [{ key: 'A', text: 'True' }, { key: 'B', text: 'False' }], answerKey: 'A' })
  ] });
  assert.equal(m.items[0].type, 'truefalse');
  assert.deepEqual(m.items[0].o, ['True', 'False']);
  assert.equal(m.items[0].a, 'A');
});

ok('identification keeps the text answer and no choices', () => {
  const m = buildExportModel({ subject: 'FAR', topics: TOPICS, items: [
    Q('a', { type: 'identification', choices: [], answerKey: '', answerText: 'Current assets less current liabilities.' })
  ] });
  assert.equal(m.items[0].type, 'identification');
  assert.deepEqual(m.items[0].o, []);
  assert.equal(m.items[0].a, 'Current assets less current liabilities.');
});

ok('a question with no answer is left out and counted when answers are on', () => {
  const m = buildExportModel({ subject: 'FAR', topics: TOPICS, items: [Q('a', { answerKey: '', answerText: '' }), Q('b')] });
  assert.equal(m.items.length, 1);
  assert.equal(m.dropped, 1);
});

ok('answers off keeps every question and marks the file as unscored', () => {
  const m = buildExportModel({ subject: 'FAR', topics: TOPICS, answers: false, items: [Q('a', { answerKey: '', answerText: '' })] });
  assert.equal(m.items.length, 1);
  assert.equal(m.hasAnswers, false);
  assert.equal(m.dropped, 0);
});

ok('a question with no catalog topic goes under General last', () => {
  const m = buildExportModel({ subject: 'FAR', topics: TOPICS, items: [Q('a', { topicIds: [] }), Q('b', { topicIds: ['t9'] })] });
  assert.deepEqual(m.items.map(x => x.t), [0, 0]);
  assert.equal(m.topics[m.topics.length - 1].code, 'General');
});

ok('the page is one html file with the reviewer sections and no outside link', () => {
  const html = buildQuizHtml(buildExportModel({ title: 'FAR drill', subject: 'FAR', topics: TOPICS, items: [Q('a')] }));
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>FAR drill<\/title>/);
  for (const part of ['topbar', 'id="tbFill"', 'id="pills"', 'id="resultsBar"', 'id="submitZone"', 'id="modalRoot"', '@media print'])
    assert.ok(html.includes(part), 'missing ' + part);
  assert.ok(!/https?:\/\//.test(html), 'no outside URL');
  assert.ok(!/tickmark/i.test(html), 'no app name');
  assert.ok(!/gemini|apiKey|api_key/i.test(html), 'no key or provider');
});

ok('a stem cannot break out of the data script', () => {
  const html = buildQuizHtml(buildExportModel({ subject: 'FAR', topics: TOPICS, items: [Q('a', { stem: '</script><img src=x onerror=alert(1)>' })] }));
  assert.ok(!html.includes('</script><img'), 'script stays closed exactly once');
  assert.ok(html.includes('\\u003c/script>'), 'the stem is escaped in the data');
  assert.ok(!html.includes('<img src=x'), 'no raw tag from the stem');
});

ok('the page shows the question, choices and answer data', () => {
  const html = buildQuizHtml(buildExportModel({ title: 'T', subject: 'FAR', topics: TOPICS, items: [Q('a')] }));
  assert.ok(html.includes('"stem":"Stem a"'));
  assert.ok(html.includes('"o":["Alpha","Beta","Gamma","Delta"]'));
  assert.ok(html.includes('"a":"B"'));
  assert.ok(html.includes('"hasAnswers":true'));
  assert.ok(html.includes('"immediate":false'));
});

ok('immediate feedback is passed to the page', () => {
  const m = buildExportModel({ subject: 'FAR', topics: TOPICS, items: [Q('a')], immediate: true });
  assert.equal(m.immediate, true);
  assert.ok(buildQuizHtml(m).includes('"immediate":true'));
});

ok('the app version is 0.50.0 in version.js and sw.js', () => {
  const v = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(v, /APP_VERSION = '0\.50\.0'/);
  assert.match(sw, /const VERSION = '0\.50\.0'/);
  assert.ok(sw.includes('./js/testbank-export.js'), 'the new file is cached');
});

console.log(n + ' checks passed');
