// Checks for the clock-time week planner. Run: node tests/week-engine.test.mjs
import assert from 'node:assert/strict';
import { normPlanCfg, toMin, toHHMM, addDays } from '../js/planner.js';
import { classSlots, phaseOn, dayCapacity, planWeek, blocksToItems, gridEntries, moveEntry, findConflicts, isTimed } from '../js/week-engine.js';
import { pickTopics } from '../js/integ-topics.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };
const hm = s => toMin(s);
const cfg = normPlanCfg({ integEnd: '2027-05-30' });
const term = { start: '2026-12-01', end: '2027-05-30' };
// The real schedule: day 0 = Sunday
const cls = (day, subject, start, end) => ({ id: subject + day, day, subject, start, end, name: subject });
const classes = [cls(2, 'MAS', '16:30', '19:30'), cls(4, 'AFAR', '12:00', '15:00'), cls(4, 'TAX', '16:30', '19:30'), cls(5, 'RFBT', '15:00', '18:00'), cls(5, 'RFBT', '18:00', '21:00'), cls(6, 'FAR', '15:00', '18:00'), cls(6, 'AUD', '18:00', '21:00')];
const SUBJECTS = ['FAR', 'AFAR', 'RFBT', 'TAX', 'AUD', 'MAS'];
const topicsBySubject = Object.fromEntries(SUBJECTS.map(s => [s, Array.from({ length: 10 }, (_, i) => ({ id: `${s}-${i}`, name: `${s} topic ${i + 1}`, status: 'open', score: 0, review: 0 }))]));
const mastery = Object.fromEntries(SUBJECTS.map(s => [s, 40]));
const MON = '2026-12-14';
const week = Array.from({ length: 7 }, (_, i) => addDays(MON, i));
const cpaleStub = by => Object.entries(by).filter(([, m]) => m > 0).map(([date, m]) => ({ date, hours: m / 60, items: [{ subject: 'FAR', gid: 'g1', name: 'CPALE topic', minutes: m, label: 'Make or review notes' }], reviews: [] }));
const integ = (extra = {}) => ({ subjects: SUBJECTS, topicsBySubject, mastery, assessments: [], recalls: [], lastStudied: {}, pick: pickTopics, ...extra });
const plan = (o = {}) => planWeek({ dates: week, cfg, classes, term, integ: integ(o.integ), buildCpale: cpaleStub, today: '2026-12-01', ...o });
const segText = c => c.segments.map(([a, b]) => `${toHHMM(a)}-${toHHMM(b)}`).join(' ');

ok('time helpers', () => { assert.equal(toMin('10:30'), 630); assert.equal(toHHMM(645), '10:45'); assert.ok(Number.isNaN(toMin('25:00'))); assert.ok(Number.isNaN(toMin(''))); });
ok('default windows: Sunday off, Thursday from 8, the rest 10 to 7', () => {
  const w = cfg.windows; assert.equal(w[0].on, false); assert.equal(w[4].start, '08:00'); assert.equal(w[1].start, '10:00'); assert.equal(w[6].end, '19:00');
});
ok('class slots read your schedule and respect the term', () => {
  assert.equal(classSlots('2026-12-17', classes, term).length, 2);
  assert.equal(classSlots('2026-12-17', classes, { start: '2027-01-04', end: '2027-05-30' }).length, 0);
  assert.equal(classSlots('2026-12-14', classes, term).length, 0);
});
ok('Monday and Wednesday are open all day, with lunch cut out', () => {
  const c = dayCapacity({ date: '2026-12-14', cfg, classes, term });
  assert.equal(segText(c), '10:00-12:00 13:00-19:00'); assert.equal(c.freeMin, 480);
});
ok('Tuesday: study stops 30 minutes before MAS and nothing after class', () => {
  const c = dayCapacity({ date: '2026-12-15', cfg, classes, term });
  assert.equal(segText(c), '10:00-12:00 13:00-16:00'); assert.equal(c.freeMin, 300);
});
ok('Thursday: morning before AFAR, a short gap before TAX, nothing after', () => {
  const c = dayCapacity({ date: '2026-12-17', cfg, classes, term });
  assert.equal(segText(c), '08:00-11:30 15:15-16:00');
});
ok('Friday and Saturday: before the 3 PM class only', () => {
  assert.equal(segText(dayCapacity({ date: '2026-12-18', cfg, classes, term })), '10:00-12:00 13:00-14:30');
  assert.equal(segText(dayCapacity({ date: '2026-12-19', cfg, classes, term })), '10:00-12:00 13:00-14:30');
});
ok('Sunday has no study time', () => { const c = dayCapacity({ date: '2026-12-20', cfg, classes, term }); assert.equal(c.freeMin, 0); assert.equal(c.off, true); });
ok('you can start earlier or later, and turn the no-study-after-class rule off', () => {
  const early = normPlanCfg({ windows: cfg.windows.map((w, i) => (i === 6 ? { ...w, start: '08:00' } : w)) });
  assert.equal(segText(dayCapacity({ date: '2026-12-19', cfg: early, classes, term })), '08:00-12:00 13:00-14:30');
  const free = normPlanCfg({ noStudyAfterClass: false });
  assert.match(segText(dayCapacity({ date: '2026-12-15', cfg: free, classes, term })), /20:00-19:00|^10:00-12:00 13:00-16:00$/);
});
ok('time already used by a locked block, or already passed today, is not offered again', () => {
  const c = dayCapacity({ date: '2026-12-14', cfg, classes, term, fixed: [{ start: hm('10:00'), end: hm('12:00') }] });
  assert.equal(segText(c), '13:00-19:00');
  const now = dayCapacity({ date: '2026-12-14', cfg, classes, term, nowMin: hm('14:10') });
  assert.equal(segText(now), '14:15-19:00');
});
ok('phase: before term start and after INTEG ends the day is CPALE only', () => {
  assert.equal(phaseOn('2026-12-14', cfg, term), 'integ'); assert.equal(phaseOn('2026-12-14', cfg, { start: '2027-01-04' }), 'cpale');
  assert.equal(phaseOn('2027-06-01', cfg, term), 'cpale');
});

const P = plan();
const blocks = P.days.flatMap(d => d.blocks);
const studyBlocks = blocks.filter(b => b.kind === 'study');
ok('a full week plans blocks on Monday to Saturday and none on Sunday', () => {
  for (const d of P.days) assert.ok(d.date === '2026-12-20' ? d.blocks.length === 0 : d.blocks.length > 0, d.date);
});
ok('every block sits inside your free segments, and never on a class', () => {
  for (const d of P.days) for (const b of d.blocks) {
    assert.ok(d.segments.some(([s, e]) => b.start >= s && b.end <= e), `${d.date} ${toHHMM(b.start)}-${toHHMM(b.end)} not in ${d.segments}`);
    for (const c of d.classes) assert.ok(b.end <= c.start || b.start >= c.end);
    assert.equal(b.start % 15, 0); assert.equal(b.end % 15, 0); assert.ok(b.end - b.start <= 150 || b.kind === 'cpale');
  }
});
ok('blocks on one day do not overlap', () => {
  for (const d of P.days) for (let i = 1; i < d.blocks.length; i++) assert.ok(d.blocks[i].start >= d.blocks[i - 1].end, d.date);
});
ok('every subject is studied at least once in the week, and twice where the time allows', () => {
  for (const s of SUBJECTS) assert.ok(studyBlocks.some(b => b.subject === s), s + ' missing');
  assert.ok(SUBJECTS.filter(s => studyBlocks.filter(b => b.subject === s).length >= 2).length >= 5);
});
ok('before a class you study that class: Thursday morning AFAR, the Thursday gap TAX, Friday RFBT, Saturday FAR, Tuesday MAS', () => {
  const at = (date, from) => studyBlocks.find(b => b.date === date && b.start >= hm(from) && b.start < hm(from) + 60) || studyBlocks.find(b => b.date === date && b.start >= hm(from));
  assert.equal(at('2026-12-17', '08:00').subject, 'AFAR');
  assert.equal(at('2026-12-17', '15:15').subject, 'TAX');
  const has = (date, subject) => studyBlocks.some(b => b.date === date && b.subject === subject && b.reason === 'prepare for class');
  assert.ok(has('2026-12-18', 'RFBT')); assert.ok(has('2026-12-19', 'FAR')); assert.ok(has('2026-12-15', 'MAS'));
  // and it is the longest block before the class
  const fri = studyBlocks.filter(b => b.date === '2026-12-18'); assert.equal(fri.find(b => b.subject === 'RFBT').minutes, Math.max(...fri.map(b => b.minutes)));
});
ok('one subject per block, a subject once a day, and a topic once in the plan', () => {
  for (const d of P.days) { const s = d.blocks.filter(b => b.kind === 'study').map(b => b.subject); assert.equal(new Set(s).size, s.length, d.date); }
  const ids = studyBlocks.flatMap(b => b.topics.map(t => t.id)); assert.equal(new Set(ids).size, ids.length);
  for (const b of studyBlocks) assert.equal(b.topics.reduce((a, t) => a + t.minutes, 0), b.minutes);
});
ok('the CPALE slice is one hour a day on days with 3+ free hours, and INTEG keeps the rest', () => {
  for (const d of P.days.filter(x => x.freeMin >= 180)) assert.equal(d.blocks.filter(b => b.kind === 'cpale').reduce((a, b) => a + b.minutes, 0), 60, d.date);
});
ok('a longer minimum study block drops short leftovers, and the default keeps them', () => {
  const total = blocks.reduce((a, b) => a + b.minutes, 0) / 60; assert.ok(total > 28 && total < 38, 'hours ' + total);
  const strict = planWeek({ dates: week, cfg: normPlanCfg({ integEnd: '2027-05-30', minStudyMin: 60 }), classes, term, integ: integ(), buildCpale: cpaleStub, today: '2026-12-01' });
  const sb = strict.days.flatMap(d => d.blocks).filter(b => b.kind === 'study'); assert.ok(sb.length && sb.every(b => b.minutes >= 60));
  assert.ok(sb.reduce((a, b) => a + b.minutes, 0) < studyBlocks.reduce((a, b) => a + b.minutes, 0));
});
ok('reviews come first in the morning, ranked, capped at half the day, never repeated on another day', () => {
  const recalls = Array.from({ length: 12 }, (_, i) => ({ topicId: 'r' + i, name: 'R' + i, subject: 'FAR', due: '2026-12-10', status: 'overdue', priority: 12 - i }));
  const R = plan({ integ: { recalls } });
  const rev = R.days.flatMap(d => d.blocks).filter(b => b.kind === 'review');
  const ids = rev.flatMap(b => b.recalls.map(r => r.id)); assert.equal(new Set(ids).size, ids.length);
  assert.equal(rev[0].date, '2026-12-14'); assert.equal(rev[0].start, hm('10:00')); assert.equal(rev[0].recalls[0].id, 'r0');
  for (const d of R.days) { const m = d.blocks.filter(b => b.kind === 'review').reduce((a, b) => a + b.minutes, 0); assert.ok(m <= Math.max(30, d.freeMin * 0.5), d.date + ' ' + m); }
  assert.ok(ids.length >= 10, 'most are placed in the week: ' + ids.length);
});
ok('a review due later in the week is not placed before its day', () => {
  const R = plan({ integ: { recalls: [{ topicId: 'late', name: 'Late', subject: 'TAX', due: '2026-12-18', status: 'upcoming', priority: 1 }] } });
  const day = R.days.find(d => d.blocks.some(b => b.kind === 'review')); assert.ok(day && day.date >= '2026-12-18');
});
ok('a locked block keeps its time and the plan works around it', () => {
  const R = plan({ fixed: { '2026-12-14': [{ start: hm('10:00'), end: hm('12:00') }] } });
  for (const b of R.days[0].blocks) assert.ok(b.start >= hm('13:00') - 0 || b.end <= hm('09:45'));
});
ok('today: nothing is planned in the past', () => {
  const R = plan({ today: '2026-12-14', nowMin: hm('15:20') });
  for (const b of R.days[0].blocks) assert.ok(b.start >= hm('15:30'), toHHMM(b.start));
});
ok('after INTEG ends the whole free day goes to CPALE', () => {
  const late = ['2027-06-07', '2027-06-08'];
  const R = planWeek({ dates: late, cfg, classes, term, integ: integ(), buildCpale: cpaleStub, today: '2026-12-01' });
  for (const d of R.days) { assert.equal(d.phase, 'cpale'); assert.ok(d.blocks.every(b => b.kind === 'cpale')); assert.ok(d.blocks.reduce((a, b) => a + b.minutes, 0) >= 360, d.date); }
});
ok('a subject left alone too long is pulled in, even when other rules would skip it', () => {
  const lastStudied = { MAS: '2026-11-20' };
  const R = planWeek({ dates: [MON], cfg, classes: [], term, integ: integ({ lastStudied, mastery: { ...mastery, MAS: 95 } }), buildCpale: cpaleStub, today: '2026-12-01' });
  assert.ok(R.days[0].blocks.some(b => b.subject === 'MAS'));
});
ok('every subject is touched within 6 days across two weeks, even with a weak subject that always ranks first', () => {
  const short = normPlanCfg({ integEnd: '2027-05-30', windows: cfg.windows.map(w => ({ ...w, start: '10:00', end: '15:00' })), cpaleFloor: 0, lunchMin: 0 });
  const dates = Array.from({ length: 14 }, (_, i) => addDays(MON, i));
  const many = Object.fromEntries(SUBJECTS.map(x => [x, Array.from({ length: 60 }, (_, i) => ({ id: `${x}-${i}`, name: `${x} ${i}`, status: 'open', score: 0, review: 0 }))]));
  const R = planWeek({ dates, cfg: short, classes: [], term, integ: integ({ topicsBySubject: many, mastery: { ...mastery, FAR: 5 } }), buildCpale: null, today: '2026-12-01' });
  for (const s of SUBJECTS) {
    const touch = R.days.flatMap(d => d.blocks).filter(b => b.subject === s).map(b => b.date).sort();
    const pts = [MON, ...touch, addDays(dates.at(-1), 1)];
    for (let k = 1; k < pts.length; k++) assert.ok((Date.parse(pts[k]) - Date.parse(pts[k - 1])) / 864e5 <= short.coverageDays, `${s} gap ${pts[k - 1]} to ${pts[k]}`);
  }
});
ok('saving writes the same two stores, with start and end times', () => {
  const { ip, plan: cp } = blocksToItems(P.days, '2026-12-14T00:00:00Z');
  assert.ok(ip.length && cp.length);
  for (const it of [...ip, ...cp]) { assert.ok(isTimed(it)); assert.equal(it.done, false); assert.ok(it.id && it.date && it.minutes > 0); }
  assert.equal(new Set(ip.map(i => i.id)).size, ip.length); assert.equal(new Set(cp.map(i => i.id)).size, cp.length);
  const s = ip.find(i => i.block === 'study'); assert.ok(s.topics.length && s.subject);
});
ok('the grid joins touching CPALE items and keeps INTEG blocks separate', () => {
  const ip = [{ id: 'a', date: MON, subject: 'FAR', block: 'study', start: '10:00', end: '12:00', minutes: 120, topics: [{ id: 't', name: 'T' }] }];
  const cp = [{ id: 'p1', date: MON, subject: 'FAR', start: '13:00', end: '13:20', minutes: 20 }, { id: 'p2', date: MON, subject: 'FAR', start: '13:20', end: '14:00', minutes: 40 }];
  const e = gridEntries(ip, cp); assert.equal(e.length, 2); assert.equal(e[1].items.length, 2); assert.equal(e[1].start, hm('13:00')); assert.equal(e[1].end, hm('14:00'));
  assert.equal(gridEntries([{ id: 'old', date: MON, subject: 'FAR', minutes: 60 }], [])[0].timed, false);
});
ok('moving and resizing snap to 15 minutes; a CPALE group and a review move whole', () => {
  const e = gridEntries([{ id: 'a', date: MON, subject: 'FAR', block: 'study', start: '10:00', end: '12:00', minutes: 120, topics: [{ id: 't1', name: 'A' }, { id: 't2', name: 'B' }] }], [])[0];
  const m = moveEntry(e, { date: addDays(MON, 1), start: hm('10:07'), end: hm('11:40') })[0];
  assert.equal(m.date, addDays(MON, 1)); assert.equal(m.start, '10:00'); assert.equal(m.end, '11:45'); assert.equal(m.minutes, 105);
  assert.equal(m.topics.reduce((a, t) => a + t.minutes, 0), 105);
  const g = gridEntries([], [{ id: 'p1', date: MON, subject: 'FAR', start: '13:00', end: '13:20', minutes: 20 }, { id: 'p2', date: MON, subject: 'FAR', start: '13:20', end: '14:00', minutes: 40 }])[0];
  const moved = moveEntry(g, { start: hm('15:00') }); assert.deepEqual(moved.map(x => [x.start, x.end]), [['15:00', '15:20'], ['15:20', '16:00']]);
  const r = gridEntries([{ id: 'r', date: MON, subject: 'Reviews', block: 'review', start: '10:00', end: '11:00', minutes: 60, recalls: [] }], [])[0];
  assert.equal(moveEntry(r, { start: hm('10:30'), end: hm('13:00') })[0].end, '11:30');
});
ok('conflicts: overlapping entries and entries on a class are flagged', () => {
  const e = gridEntries([{ id: 'a', date: MON, subject: 'FAR', block: 'study', start: '10:00', end: '11:00', minutes: 60 }, { id: 'b', date: MON, subject: 'TAX', block: 'study', start: '10:30', end: '11:30', minutes: 60 }, { id: 'c', date: MON, subject: 'AUD', block: 'study', start: '14:00', end: '15:00', minutes: 60 }], []);
  const bad = findConflicts(e, { [MON]: [{ start: hm('14:30'), end: hm('16:00') }] });
  assert.deepEqual([...bad].sort(), ['a', 'b', 'c']);
  assert.equal(findConflicts(e.slice(0, 1), {}).size, 0);
});
console.log(n + ' checks passed');
