// Checks for the 0.45.0 review scheduling model. Run: node tests/recall-engine.test.mjs
import assert from 'node:assert/strict';
import { normRecallCfg, bandOf, pctOf, ratingToBand, bandToRating, bandOfRecall, newSched, advance, evidenceFactor, retentionStats, tuneFactor,
  replaySched, placeDue, completeRecall, isMastered, dueByTopic, reviewPriority, reviewForecast, addCalendarDays, daysBetween } from '../js/recall.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };
const cfg = normRecallCfg({});
const rec = (topicId, completedAt, band, extra = {}) => ({ id: topicId + completedAt, topicId, status: 'completed', completedAt, createdAt: completedAt + 'T08:00', band, ...extra });
// run a sequence of bands from new, with no tuning, evidence or cap
const run = bands => { let s = newSched(cfg); const out = []; for (const b of bands) { s = advance(s, b, { cfg }); out.push(s.interval); } return { s, out }; };

ok('score bands use 90 and 85 by default, and follow the settings', () => {
  assert.equal(bandOf(90), 'got-it'); assert.equal(bandOf(89.9), 'close'); assert.equal(bandOf(85), 'close'); assert.equal(bandOf(84.9), 'weak');
  assert.equal(bandOf(91, { gotIt: 92 }), 'close'); assert.equal(bandOf(92, { gotIt: 92 }), 'got-it'); assert.equal(bandOf(NaN), '');
  assert.equal(pctOf(18, 20), 90); assert.equal(pctOf(17, 20), 85); assert.ok(Number.isNaN(pctOf(1, 0)));
});
ok('settings are kept in range: the re-study line is always below the got-it line', () => {
  const c = normRecallCfg({ gotIt: 80, closeLine: 95 }); assert.ok(c.close < c.gotIt);
  assert.equal(normRecallCfg({ gotIt: 'x' }).gotIt, 90); assert.equal(normRecallCfg({ recallMinQ: 1 }).minQ, 5); assert.equal(normRecallCfg({ recallTune: false }).tune, false);
});
ok('old ratings map to bands and back', () => {
  assert.equal(ratingToBand('forgot'), 'weak'); assert.equal(ratingToBand('partly'), 'close'); assert.equal(ratingToBand('got-it'), 'got-it');
  assert.equal(bandToRating('weak'), 'forgot'); assert.equal(bandOfRecall({ rating: 'partly' }), 'close'); assert.equal(bandOfRecall({ band: 'got-it', rating: 'forgot' }), 'got-it');
});
ok('a new topic walks 1 day, 3 days, then graduates to 7 on Got it', () => {
  assert.deepEqual(run(['got-it', 'got-it', 'got-it']).out, [1, 3, 7]);
  assert.deepEqual(run(['close', 'close', 'close']).out, [1, 3, 4]);
});
ok('intervals now keep growing from the last gap (the old ladder stopped at 14)', () => {
  const { out, s } = run(['got-it', 'got-it', 'got-it', 'got-it', 'got-it', 'got-it', 'got-it']);
  assert.deepEqual(out.slice(0, 3), [1, 3, 7]);
  for (let i = 3; i < out.length; i++) assert.ok(out[i] > out[i - 1], 'grows at step ' + i);
  assert.ok(out[3] >= 14 && out[4] >= 28 && out[6] > 60, JSON.stringify(out));
  assert.ok(s.ease > 2 && s.ease <= 2.6);
});
ok('a Weak review in learning restarts the steps without counting as a lapse', () => {
  const { s, out } = run(['got-it', 'weak']); assert.equal(out[1], 1); assert.equal(s.step, 0); assert.equal(s.lapses, 0); assert.equal(s.phase, 'learn');
});
ok('Close holds the gap and lowers ease a little', () => {
  const base = run(['got-it', 'got-it', 'got-it', 'got-it']).s;
  const c = advance(base, 'close', { cfg }); assert.equal(c.interval, base.interval); assert.equal(c.phase, 'review'); assert.ok(c.ease < base.ease);
});
ok('Weak in review is a lapse: 1 day, 3 days, then 40% of the old gap, and ease drops', () => {
  const base = run(['got-it', 'got-it', 'got-it', 'got-it', 'got-it']).s;   // a long gap
  const old = base.interval;
  let s = advance(base, 'weak', { cfg });
  assert.equal(s.phase, 'relearn'); assert.equal(s.interval, 1); assert.equal(s.lapses, 1); assert.ok(s.ease < base.ease);
  s = advance(s, 'got-it', { cfg }); assert.equal(s.interval, 3);
  s = advance(s, 'got-it', { cfg }); assert.equal(s.phase, 'review'); assert.equal(s.interval, Math.max(3, Math.round(old * 0.4)));
});
ok('after a lapse the gap climbs again instead of jumping back (old model went straight to 7)', () => {
  let s = run(['got-it', 'got-it', 'got-it', 'got-it', 'got-it']).s; const before = s.interval;
  s = advance(s, 'weak', { cfg }); s = advance(s, 'got-it', { cfg }); s = advance(s, 'got-it', { cfg });
  const back = s.interval; s = advance(s, 'got-it', { cfg });
  assert.ok(back < before && s.interval > back);
});
ok('four lapses mark a leech', () => {
  let s = run(['got-it', 'got-it', 'got-it', 'got-it']).s;
  for (let i = 0; i < 4; i++) { s = advance(s, 'weak', { cfg }); s = advance(s, 'got-it', { cfg }); s = advance(s, 'got-it', { cfg }); }
  assert.equal(s.lapses, 4); assert.equal(s.leech, true);
});
ok('ease stays between 1.3 and 2.6', () => {
  let s = run(Array(20).fill('got-it')).s; assert.ok(s.ease <= 2.6);
  s = run(['got-it', 'got-it', 'got-it']).s; for (let i = 0; i < 12; i++) s = advance(advance(advance(s, 'weak', { cfg }), 'got-it', { cfg }), 'got-it', { cfg });
  assert.ok(s.ease >= 1.3 && s.ease < 1.5);
});
ok('a late Got it is credited from the real gap, capped at double', () => {
  const s = run(['got-it', 'got-it', 'got-it']).s;   // 7 days
  assert.equal(advance(s, 'got-it', { cfg, gap: 7 }).interval, 14);
  assert.equal(advance(s, 'got-it', { cfg, gap: 10 }).interval, 20);
  assert.equal(advance(s, 'got-it', { cfg, gap: 60 }).interval, 28);
  assert.equal(advance(s, 'got-it', { cfg, gap: 3 }).interval, 14);   // early: no extra credit
});
ok('evidence: both strong x1.15, both weak x0.8, mixed or missing 1', () => {
  assert.equal(evidenceFactor(85, 90), 1.15); assert.equal(evidenceFactor(40, 50), 0.8); assert.equal(evidenceFactor(85, 50), 1);
  assert.equal(evidenceFactor(70, 90), 1); assert.equal(evidenceFactor(null, null), 1);
  assert.equal(evidenceFactor(85, null), 1); assert.equal(evidenceFactor(0, null), 1);   // one signal alone never moves the gap
});
ok('the board date caps a gap at half the days left', () => {
  const s = run(['got-it', 'got-it', 'got-it', 'got-it', 'got-it']).s;
  const r = completeRecall({ prior: [], all: [], completedAt: '2027-10-02', band: 'got-it', cfg, boardDate: '2027-10-22' });
  assert.ok(r.cap === 10 && r.sched.interval <= 10); assert.ok(r.nextDue < '2027-10-22');
  const far = completeRecall({ prior: [], all: [], completedAt: '2026-12-14', band: 'got-it', cfg, boardDate: '2027-10-22' });
  assert.equal(far.cap, 156); assert.equal(far.sched.interval, 1);
  void s;
});
ok('the default board date is 22 October 2027 when none is set', () => {
  const r = completeRecall({ prior: [], all: [], completedAt: '2027-10-20', band: 'got-it', cfg });
  assert.equal(r.cap, 1);
});
ok('Sundays: long gaps move back to Saturday, short ones forward to Monday', () => {
  assert.equal(new Date('2026-12-20T00:00:00Z').getUTCDay(), 0);
  assert.equal(placeDue('2026-12-13', 7), '2026-12-19');   // 12-20 is a Sunday
  assert.equal(placeDue('2026-12-19', 1), '2026-12-21');   // short gap goes forward
  assert.equal(placeDue('2026-12-17', 3), '2026-12-19');   // lands on Sunday 20 -> Saturday for >= 3
});
ok('load spreading moves a week-or-longer gap one day off a crowded day, never onto Sunday', () => {
  assert.equal(placeDue('2026-12-14', 7, { load: { '2026-12-21': 5, '2026-12-22': 0, '2026-12-20': 0 } }), '2026-12-22');
  assert.equal(placeDue('2026-12-14', 7, { load: { '2026-12-21': 1 } }), '2026-12-22');
  assert.equal(placeDue('2026-12-14', 7, {}), '2026-12-21');
  assert.equal(placeDue('2026-12-14', 3, { load: { '2026-12-17': 9 } }), '2026-12-17');   // short gaps are never moved
});
ok('replaying an old recall history gives the new model a sensible state', () => {
  const h = [rec('t', '2026-11-01', null, { rating: 'got-it' }), rec('t', '2026-11-02', null, { rating: 'got-it' }), rec('t', '2026-11-05', null, { rating: 'partly' }), rec('t', '2026-11-12', null, { rating: 'got-it' })];
  const { state, lastAt } = replaySched(h, cfg);
  assert.equal(lastAt, '2026-11-12'); assert.equal(state.phase, 'review'); assert.ok(state.interval >= 4);
});
ok('a saved snapshot is trusted over a replay', () => {
  const snap = { phase: 'review', step: 0, interval: 21, ease: 2.2, lapses: 1, resume: 0, leech: false };
  assert.deepEqual(replaySched([rec('t', '2026-11-01', 'weak', { sched: snap })], cfg).state, { ...newSched(cfg), ...snap });
});
ok('pass rate: too few results change nothing; low shrinks, high stretches', () => {
  const mk = (bands) => bands.map((b, i) => rec('t' + i, addCalendarDays('2026-11-01', i), b));
  assert.equal(tuneFactor(mk(['weak', 'weak', 'weak']), cfg), 1);
  assert.equal(tuneFactor(mk(Array(10).fill('weak')), cfg), 0.9);
  assert.equal(tuneFactor(mk(Array(20).fill('got-it')), cfg), 1.1);
  assert.equal(tuneFactor(mk([...Array(9).fill('got-it'), 'weak']), cfg), 1);
  assert.equal(tuneFactor(mk(Array(20).fill('got-it')), { ...cfg, tune: false }), 1);
  const st = retentionStats(mk(['got-it', 'close', 'weak', 'got-it']), cfg); assert.equal(st.n, 4); assert.equal(st.retained, 0.75); assert.equal(st.mastered, 0.5);
});
ok('the pass-rate factor reaches the interval it is applied to', () => {
  const all = Array.from({ length: 12 }, (_, i) => rec('x' + i, addCalendarDays('2026-11-01', i), 'got-it'));
  const prior = [rec('t', '2026-11-01', 'got-it', { sched: { phase: 'review', step: 0, interval: 20, ease: 2.0, lapses: 0, resume: 0, leech: false } })];
  const tuned = completeRecall({ prior, all, completedAt: '2026-11-21', band: 'got-it', cfg, boardDate: '2027-10-22' });
  const flat = completeRecall({ prior, all, completedAt: '2026-11-21', band: 'got-it', cfg: { ...cfg, tune: false }, boardDate: '2027-10-22' });
  assert.equal(flat.sched.interval, 40); assert.equal(tuned.sched.interval, 44);
});
ok('mastered = the last two reviews both Got it', () => {
  assert.equal(isMastered([rec('t', '2026-11-01', 'got-it'), rec('t', '2026-11-09', 'got-it')]), true);
  assert.equal(isMastered([rec('t', '2026-11-01', 'got-it'), rec('t', '2026-11-09', 'close')]), false);
  assert.equal(isMastered([rec('t', '2026-11-01', 'got-it')]), false);
});
ok('due dates: latest review wins; a first review is scheduled only when nothing is completed', () => {
  const recalls = [rec('a', '2026-11-01', 'got-it', { nextDue: '2026-11-02' }), rec('a', '2026-11-02', 'got-it', { nextDue: '2026-11-05' }), rec('c', '2026-11-03', 'weak', { nextDue: '2026-11-04' })];
  const m = dueByTopic(recalls, { a: { firstRecallDue: '2026-12-30' }, b: { firstRecallDue: '2026-12-15' }, c: {}, d: {} });
  assert.equal(m.get('a').due, '2026-11-05'); assert.equal(m.get('a').first, false);
  assert.equal(m.get('b').due, '2026-12-15'); assert.equal(m.get('b').first, true);
  assert.equal(m.get('c').band, 'weak'); assert.ok(!m.has('d'));
});
ok('priority: later (relative to its own gap), more lapses and weaker results come first', () => {
  const base = { today: '2026-12-14', interval: 7 };
  const a = reviewPriority({ ...base, due: '2026-12-14' }), b = reviewPriority({ ...base, due: '2026-12-07' });
  assert.ok(b > a);
  assert.ok(reviewPriority({ ...base, due: '2026-12-14', lapses: 2 }) > a);
  assert.ok(reviewPriority({ ...base, due: '2026-12-14', band: 'weak' }) > reviewPriority({ ...base, due: '2026-12-14', band: 'close' }));
  assert.ok(reviewPriority({ today: '2026-12-14', due: '2026-12-10', interval: 3 }) > reviewPriority({ today: '2026-12-14', due: '2026-12-10', interval: 30 }));
});
ok('forecast: overdue counts in week one; minutes follow the review length', () => {
  const f = reviewForecast({ dues: ['2026-12-01', '2026-12-14', '2026-12-21', '2026-12-22', '2027-03-01', 'bad'], perMin: 30, start: '2026-12-14', weeks: 4 });
  assert.equal(f.length, 4); assert.equal(f[0].count, 2); assert.equal(f[0].minutes, 60); assert.equal(f[1].count, 2); assert.equal(f[2].count, 0);
});
ok('a full cycle from today: dates are real days, never Sunday, never past the board date', () => {
  let prior = [], at = '2026-12-14', seen = [];
  for (let i = 0; i < 14; i++) {
    const r = completeRecall({ prior, all: prior, completedAt: at, band: 'got-it', cfg, boardDate: '2027-10-22' });
    assert.notEqual(new Date(r.nextDue + 'T00:00:00Z').getUTCDay(), 0); assert.ok(r.nextDue > at && r.nextDue < '2027-10-22');
    prior = [...prior, { id: 'r' + i, topicId: 't', status: 'completed', completedAt: at, createdAt: at + 'T08', band: 'got-it', sched: r.sched, nextDue: r.nextDue }];
    seen.push(daysBetween(at, r.nextDue)); at = r.nextDue;
  }
  assert.ok(Math.max(...seen) > 30, 'gaps grow: ' + seen.join(','));
});
console.log(n + ' checks passed');
