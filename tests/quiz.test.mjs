// Checks for the quiz builder, the scorer and the assessment write (0.48.0, phase 4.7c).
// Run: node tests/quiz.test.mjs
import assert from 'node:assert/strict';
import { shuffle, filterPool, orderPool, quizItems, buildQuiz, isCorrect, scoreRun, newRun, wrongItems, assessmentFromRun } from '../js/quiz.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };
// A small deterministic generator, so a shuffle is the same on every run.
const seeded = (seed = 1) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

const Q = (id, patch = {}) => ({ id, subject: 'FAR', type: 'mcq', stem: 'Stem ' + id, choices: [{ key: 'A', text: 'one' }, { key: 'B', text: 'two' }], answerKey: 'A', answerText: 'one', explanation: '', topicIds: [], hash: id, ...patch });

ok('shuffle keeps every item and leaves the input alone', () => {
  const src = [1, 2, 3, 4, 5], out = shuffle(src, seeded(7));
  assert.equal(out.length, 5);
  assert.deepEqual([...out].sort(), [1, 2, 3, 4, 5]);
  assert.deepEqual(src, [1, 2, 3, 4, 5]);
});
ok('filterPool uses subject, topics and type', () => {
  const list = [Q('a', { topicIds: ['t1'] }), Q('b', { subject: 'TAX', topicIds: ['t1'] }), Q('c', { type: 'identification', topicIds: ['t2'] })];
  assert.equal(filterPool(list, { subject: 'FAR' }).length, 2);
  assert.equal(filterPool(list, { subject: 'FAR', topicIds: ['t1'] }).length, 1);
  assert.equal(filterPool(list, { subject: 'FAR', type: 'identification' }).length, 1);
  assert.equal(filterPool(list, {}).length, 3);
});
ok('the weakest mix puts the lowest self-rating first and unrated questions last', () => {
  const list = [Q('a', { topicIds: ['t1'] }), Q('b', { topicIds: ['t2'] }), Q('c', { topicIds: [] }), Q('d', { topicIds: ['t3'] })];
  const selfOf = id => ({ t1: 8, t2: 3, t3: 5 })[id] ?? null;
  const out = orderPool(list, 'weakest', { selfOf, rnd: seeded(3) }).map(q => q.id);
  assert.deepEqual(out, ['b', 'd', 'a', 'c']);
});
ok('the not-quizzed mix puts a new question first', () => {
  const list = [Q('a'), Q('b'), Q('c')];
  const out = orderPool(list, 'new', { quizzed: new Set(['a', 'c']), rnd: seeded(2) }).map(q => q.id);
  assert.equal(out[0], 'b');
  assert.deepEqual(out.slice(1).sort(), ['a', 'c']);
});
ok('quiz items are a snapshot with the answer cleared', () => {
  const items = quizItems([Q('a')], { rnd: seeded(5) });
  assert.equal(items[0].questionId, 'a');
  assert.equal(items[0].choice, '');
  assert.equal(items[0].correct, null);
  assert.equal(items[0].choices.length, 2);
  assert.deepEqual(items[0].choices.map(c => c.key).sort(), ['A', 'B']);
});
ok('buildQuiz cuts to the count and reports the matched total', () => {
  const list = Array.from({ length: 12 }, (_, i) => Q('q' + i));
  const out = buildQuiz(list, { subject: 'FAR', count: 5 }, { rnd: seeded(9) });
  assert.equal(out.matched, 12);
  assert.equal(out.items.length, 5);
  assert.equal(new Set(out.items.map(i => i.questionId)).size, 5);
});
ok('buildQuiz returns nothing when the filters match nothing', () => {
  const out = buildQuiz([Q('a')], { subject: 'TAX' }, { rnd: seeded(1) });
  assert.equal(out.matched, 0);
  assert.equal(out.items.length, 0);
});
ok('a choice answer is right by letter and wrong by another letter', () => {
  const it = { type: 'mcq', answerKey: 'B', answerText: 'two' };
  assert.equal(isCorrect(it, 'b'), true);
  assert.equal(isCorrect(it, 'A'), false);
  assert.equal(isCorrect(it, ''), false);
});
ok('an identification answer ignores case, spacing and punctuation', () => {
  const it = { type: 'identification', answerText: 'Current assets less current liabilities.' };
  assert.equal(isCorrect(it, ' current assets less current LIABILITIES '), true);
  assert.equal(isCorrect(it, 'Current assets'), false);
});
ok('scoreRun counts the answered items only', () => {
  const r = { items: [{ correct: true }, { correct: false }, { correct: null }] };
  assert.deepEqual(scoreRun(r), { answered: 2, count: 3, correct: 1, accuracy: 50 });
  assert.equal(scoreRun({ items: [] }).accuracy, null);
});
ok('wrongItems keeps the wrong ones and clears their answer', () => {
  const run = newRun([{ questionId: 'a', correct: true, choice: 'A' }, { questionId: 'b', correct: false, choice: 'C', ms: 900, choices: [{ key: 'A', text: 'x' }] }], { subject: 'FAR' });
  const out = wrongItems(run);
  assert.equal(out.length, 1);
  assert.equal(out[0].choice, '');
  assert.equal(out[0].correct, null);
  assert.equal(out[0].ms, 0);
  assert.notEqual(out[0].choices, run.items[1].choices);
});
ok('assessmentFromRun makes one row per topic and keeps the count', () => {
  const run = newRun([
    { questionId: 'a', correct: true, ms: 60000, topicIds: ['t1'] },
    { questionId: 'b', correct: false, ms: 60000, topicIds: ['t1'] },
    { questionId: 'c', correct: true, ms: 0, topicIds: ['t2'] },
    { questionId: 'd', correct: true, ms: 0, topicIds: [] }
  ], { subject: 'FAR' });
  run.finishedAt = '2026-12-14T10:00:00Z';
  const made = assessmentFromRun(run, { typeId: 't-quiz', attemptKind: 'repeat', attemptNo: 2, now: new Date(2026, 11, 14, 10, 0, 0) });
  assert.ok(made);
  assert.equal(made.assessment.subject, 'FAR');
  assert.equal(made.assessment.date, '2026-12-14');
  assert.equal(made.assessment.typeId, 't-quiz');
  assert.equal(made.assessment.attemptKind, 'repeat');
  assert.equal(made.assessment.attemptNo, 2);
  assert.equal(made.assessment.minutes, 2);
  assert.match(made.assessment.notes, /4 question\(s\)/);
  assert.match(made.assessment.notes, /1 had no topic/);
  assert.equal(made.rows.length, 2);
  const t1 = made.rows.find(r => r.groupId === 't1');
  assert.deepEqual(t1, { groupId: 't1', mode: 'count', correct: 1, total: 2, unanswered: 0 });
  assert.equal(made.rows.find(r => r.groupId === 't2').correct, 1);
});
ok('assessmentFromRun writes nothing without a topic or without an answer', () => {
  const noTopic = newRun([{ questionId: 'a', correct: true, topicIds: [] }], { subject: 'FAR' });
  assert.equal(assessmentFromRun(noTopic, { typeId: 't-quiz' }), null);
  const noAnswer = newRun([{ questionId: 'a', correct: null, topicIds: ['t1'] }], { subject: 'FAR' });
  assert.equal(assessmentFromRun(noAnswer, { typeId: 't-quiz' }), null);
});
console.log(n + ' checks passed');
