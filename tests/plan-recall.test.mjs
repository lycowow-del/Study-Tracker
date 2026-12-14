// Reviews in the INTEG day: ranked by priority, and a block that fits one review always gets one. Run: node tests/plan-recall.test.mjs
import assert from 'node:assert/strict';
import { integDay } from '../js/plan-rules.js';
import { normPlanCfg } from '../js/planner.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };
const monday = '2026-12-14';
const topics = [1, 2, 3].map(i => ({ id: 't' + i, name: 'Topic ' + i, status: 'open', size: 1, minutes: 30 }));
const day = (hours, recalls, extra = {}) => integDay({ date: monday, cfg: normPlanCfg({ hours: [0, hours, hours, hours, hours, hours, hours], integEnd: '2027-03-01', cpaleFloor: 0, ...extra }),
  subjects: ['FAR'], topicsBySubject: { FAR: topics }, mastery: { FAR: 40 }, recalls, pick: (open, count) => open.slice(0, count) });
const rc = (id, priority, status = 'due', due = '2026-12-14') => ({ topicId: id, name: 'FAR · ' + id, subject: 'FAR', due, status, priority });

ok('default review length is 30 minutes, and a length you set is kept', () => {
  assert.equal(normPlanCfg({}).reviewMinutes, 30);
  assert.equal(normPlanCfg({ reviewMinutes: 20 }).reviewMinutes, 30);                       // the old default is replaced
  assert.equal(normPlanCfg({ reviewMinutes: 45, reviewMinutesSet: true }).reviewMinutes, 45);
  assert.equal(normPlanCfg({ reviewMinutes: 20, reviewMinutesSet: true }).reviewMinutes, 20);
});
ok('review lines are kept in range, with the re-study line under the got-it line', () => {
  const c = normPlanCfg({ gotIt: 92, closeLine: 99 }); assert.equal(c.gotIt, 92); assert.ok(c.closeLine < c.gotIt);
  const d = normPlanCfg({}); assert.equal(d.gotIt, 90); assert.equal(d.closeLine, 85); assert.equal(d.recallMinQ, 10); assert.equal(d.recallTune, true);
});
ok('a 3-hour block takes up to half for reviews, highest priority first, and studies the rest', () => {
  const d = day(3, [rc('a', 0.2), rc('b', 2.5), rc('c', 1.1), rc('d', 0.1)]);
  assert.equal(d.phase, 'integ');
  assert.deepEqual(d.recalls.map(r => r.id), ['b', 'c', 'a'].slice(0, d.recalls.length));
  const per = 30; assert.ok(d.recalls.length * per <= d.integMin * 0.5 + per);
  assert.ok(d.topics.length > 0, 'new topics still fill the rest');
});
ok('a block that fits one review always gets one, even under double the review length', () => {
  const d = day(1, [rc('a', 1), rc('b', 3)]);
  assert.ok(d.integMin >= 30, 'block ' + d.integMin);
  assert.equal(d.recalls.length >= 1, true); assert.equal(d.recalls[0].id, 'b');
});
ok('without priorities the old order holds: overdue first, then oldest', () => {
  const d = day(3, [rc('late', 0, 'due', '2026-12-14'), rc('old', 0, 'overdue', '2026-12-08'), rc('mid', 0, 'overdue', '2026-12-10')]);
  assert.deepEqual(d.recalls.map(r => r.id).slice(0, 2), ['old', 'mid']);
});
ok('upcoming reviews are never planned', () => {
  assert.equal(day(3, [rc('a', 9, 'upcoming', '2026-12-30')]).recalls.length, 0);
});
console.log(n + ' checks passed');
