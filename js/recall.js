// INTEG active-recall scheduling. Dates are local calendar dates (not elapsed UTC hours).
export const RECALL_INTERVALS = [1, 3, 7, 14, 30];

export function addCalendarDays(day, count) {
  const [y, m, d] = String(day).slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + count));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function rollSunday(day) {
  const [y, m, d] = String(day).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0 ? addCalendarDays(day, 1) : day;
}

const baseInterval = rating => rating === 'forgot' ? 1 : rating === 'partly' ? 3 : rating === 'got-it' ? 7 : 1;
const evidenceVote = value => value < 60 ? -1 : value >= 80 ? 1 : 0;

// Step one rung only when all available topic-level signals agree. A missing or mixed signal
// leaves the rating-based interval alone. A direct "Forgot" rating always stays at one day.
export function adaptiveInterval(rating, trackerMastery, quizAccuracy) {
  const base = baseInterval(rating);
  if (rating === 'forgot') return 1;
  const votes = [trackerMastery, quizAccuracy].filter(Number.isFinite).map(evidenceVote);
  if (!votes.length || votes.some(v => v === 0) || votes.some(v => v !== votes[0])) return base;
  const index = RECALL_INTERVALS.indexOf(base);
  const shifted = Math.max(0, Math.min(RECALL_INTERVALS.length - 1, index + votes[0]));
  return RECALL_INTERVALS[shifted];
}

export function nextDueDate({ completedAt, attemptNo, rating, trackerMastery = null, quizAccuracy = null }) {
  const day = String(completedAt || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  // Fixed first and second checkpoints. The third completed recall is the Day 3 checkpoint;
  // adaptive scheduling starts after it.
  const interval = attemptNo === 1 ? 1 : attemptNo === 2 ? 3 : adaptiveInterval(rating, trackerMastery, quizAccuracy);
  return rollSunday(addCalendarDays(day, interval));
}

export function lastStudyDayBefore(day) {
  let previous = addCalendarDays(day, -1);
  if (new Date(`${previous}T00:00:00Z`).getUTCDay() === 0) previous = addCalendarDays(previous, -1);
  return previous;
}

// Only explicitly topic-linked assessments can pull a due date forward. Keep an already-earlier
// due date; don't retroactively schedule a missed pre-exam day.
export function pullDueBeforeAssessment(normalDue, events, topicId, today, notBefore = today) {
  if (!normalDue) return '';
  // Keep a missed pre-assessment recall overdue after the assessment date passes. The event
  // must be on/after the last completed recall, so old assessments never pull a new cycle back.
  const eligible = (events || []).filter(e => e.topicId === topicId && e.date >= notBefore && e.date < normalDue)
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const event of eligible) {
    const day = lastStudyDayBefore(event.date);
    if (day < normalDue) return day;
  }
  return normalDue;
}

export function dueStatus(day, today) {
  if (!day) return 'not-scheduled';
  return day < today ? 'overdue' : day === today ? 'due' : 'upcoming';
}

// ===========================================================================
// 0.45.0 — scheduling model with a per-topic ease, score-based results, a board-date cap
// and a pass-rate adjustment. Everything below is pure: no DOM, no IndexedDB.
//
//   Got it  (score >= gotIt, default 90%)    the gap grows: previous gap x ease
//   Close   (score >= close, default 85%)    the gap is held, with a fresh set of questions
//   Weak    (score <  close)                 a lapse: re-study, then 1 day, then 3, then 40% of the old gap
//
// New topics walk 1 day, 3 days, then graduate (7 days after Got it, 4 after Close), as before.
// ===========================================================================
export const RECALL_CFG = {
  gotIt: 90, close: 85, minQ: 10, learn: [1, 3], gradGood: 7, gradClose: 4,
  ease0: 2.0, easeMin: 1.3, easeMax: 2.6, leechAt: 4, relearnShare: 0.4,
  tune: true, tuneLow: 0.8, tuneHigh: 0.95, tuneWindow: 20, tuneMin: 10, boardDefault: '2027-10-22'
};
const clampN = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb; };

// Accepts either recall settings or the planner's saved settings (gotIt, closeLine, recallMinQ, recallTune).
export function normRecallCfg(c = {}) {
  const src = c || {};
  const gotIt = clampN(src.gotIt, 50, 100, RECALL_CFG.gotIt);
  const close = Math.min(gotIt - 1, clampN(src.close != null ? src.close : src.closeLine, 30, 99, RECALL_CFG.close));
  return { ...RECALL_CFG, gotIt, close, minQ: Math.round(clampN(src.minQ != null ? src.minQ : src.recallMinQ, 5, 100, RECALL_CFG.minQ)),
    tune: src.tune != null ? src.tune !== false : src.recallTune !== false };
}

export const daysBetween = (from, to) => Math.round((Date.parse(String(to).slice(0, 10) + 'T00:00:00Z') - Date.parse(String(from).slice(0, 10) + 'T00:00:00Z')) / 864e5);
const isSunday = day => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

export const pctOf = (correct, total) => (Number(total) > 0 ? Math.round(1000 * Number(correct) / Number(total)) / 10 : NaN);
export function bandOf(pct, cfg = RECALL_CFG) {
  if (!Number.isFinite(pct)) return '';
  const c = normRecallCfg(cfg);
  return pct >= c.gotIt ? 'got-it' : pct >= c.close ? 'close' : 'weak';
}
export const ratingToBand = rating => (rating === 'got-it' ? 'got-it' : rating === 'partly' ? 'close' : 'weak');
export const bandToRating = band => (band === 'got-it' ? 'got-it' : band === 'close' ? 'partly' : 'forgot');
export const BAND_LABEL = { 'got-it': 'Got it', close: 'Close', weak: 'Weak' };
// A saved recall keeps its band. Older recalls only have a rating, so that is mapped.
export const bandOfRecall = r => (r && ['got-it', 'close', 'weak'].includes(r.band) ? r.band : ratingToBand(r && r.rating));

export const newSched = (cfg = RECALL_CFG) => ({ phase: 'learn', step: 0, interval: 0, ease: normRecallCfg(cfg).ease0, lapses: 0, resume: 0, leech: false });

// Evidence from the Tracker and recent quizzes nudges growth, but only when both signals exist and agree.
// Both strong (80% or more): x1.15. Both weak (under 60%): x0.8. One missing, mixed or middling: no change.
export function evidenceFactor(trackerMastery, quizAccuracy) {
  if (!Number.isFinite(trackerMastery) || !Number.isFinite(quizAccuracy)) return 1;
  const votes = [trackerMastery, quizAccuracy].map(v => (v < 60 ? -1 : v >= 80 ? 1 : 0));
  if (votes.some(v => v === 0) || votes[0] !== votes[1]) return 1;
  return votes[0] > 0 ? 1.15 : 0.8;
}

// The most recent results decide whether gaps are too long or too short.
// Aim: about 90% of reviews at or above the re-study line. Under 80%: shrink. Over 95%: stretch.
export function retentionStats(recalls, cfgIn = RECALL_CFG) {
  const cfg = normRecallCfg(cfgIn);
  const done = (recalls || []).filter(r => r && r.status === 'completed')
    .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)) || String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, cfg.tuneWindow);
  const bands = done.map(bandOfRecall);
  const n = bands.length;
  return { n, retained: n ? bands.filter(b => b !== 'weak').length / n : null, mastered: n ? bands.filter(b => b === 'got-it').length / n : null };
}
export function tuneFactor(recalls, cfgIn = RECALL_CFG) {
  const cfg = normRecallCfg(cfgIn);
  if (!cfg.tune) return 1;
  const s = retentionStats(recalls, cfg);
  if (s.n < cfg.tuneMin) return 1;
  return s.retained < cfg.tuneLow ? 0.9 : s.retained > cfg.tuneHigh ? 1.1 : 1;
}

// One review changes the topic's state. ctx: { cfg, gap, evidenceFactor, tuneFactor, cap }
// gap = days since the previous review. cap = the longest allowed gap (board date).
export function advance(prev, band, ctx = {}) {
  const cfg = normRecallCfg(ctx.cfg), s = { ...(prev || newSched(cfg)) };
  const m = Number.isFinite(ctx.evidenceFactor) ? ctx.evidenceFactor : 1, t = Number.isFinite(ctx.tuneFactor) ? ctx.tuneFactor : 1;
  const cap = Number.isFinite(ctx.cap) ? Math.max(1, Math.floor(ctx.cap)) : Infinity;
  if (s.phase === 'learn' || s.phase === 'relearn') {
    if (band === 'weak') {
      if (s.phase === 'relearn') { s.lapses += 1; s.ease = Math.max(cfg.easeMin, round2(s.ease - 0.2)); }
      s.step = 0; s.interval = cfg.learn[0];
    } else {
      s.step += 1;
      if (s.phase === 'learn') {
        if (s.step >= 3) { s.phase = 'review'; s.step = 0; s.interval = band === 'got-it' ? cfg.gradGood : cfg.gradClose; }
        else s.interval = cfg.learn[s.step - 1];
      } else if (s.step >= 2) { s.phase = 'review'; s.step = 0; s.interval = Math.max(3, s.resume || 3); }
      else s.interval = cfg.learn[1];
    }
  } else {
    const I = Math.max(1, s.interval || cfg.learn[0]);
    if (band === 'got-it') {
      const base = Number.isFinite(ctx.gap) && ctx.gap >= I ? Math.min(ctx.gap, 2 * I) : I;
      s.interval = Math.max(I + 1, Math.round(base * s.ease * m * t));
      s.ease = Math.min(cfg.easeMax, round2(s.ease + 0.05));
    } else if (band === 'close') {
      s.interval = I;
      s.ease = Math.max(cfg.easeMin, round2(s.ease - 0.1));
    } else {
      s.lapses += 1; s.ease = Math.max(cfg.easeMin, round2(s.ease - 0.2));
      s.phase = 'relearn'; s.step = 0; s.resume = Math.max(3, Math.round(I * cfg.relearnShare)); s.interval = cfg.learn[0];
    }
  }
  s.interval = Math.max(1, Math.min(s.interval, cap));
  s.leech = s.lapses >= cfg.leechAt;
  return s;
}
const round2 = v => Math.round(v * 100) / 100;

// Replays a topic's completed recalls (oldest first) into its current state.
// A recall saved by this model carries its own snapshot, which is trusted. Older recalls are replayed.
export function replaySched(history, cfgIn = RECALL_CFG) {
  const cfg = normRecallCfg(cfgIn);
  const list = (history || []).filter(r => r && r.status === 'completed')
    .sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)) || String(a.createdAt).localeCompare(String(b.createdAt)));
  let state = newSched(cfg), lastAt = '';
  for (const r of list) {
    if (r.sched && r.sched.phase) state = { ...newSched(cfg), ...r.sched };
    else {
      const ev = r.evidence || {};
      state = advance(state, bandOfRecall(r), { cfg, gap: lastAt ? daysBetween(lastAt, r.completedAt) : null, evidenceFactor: evidenceFactor(ev.trackerMastery, ev.quizAccuracy) });
    }
    lastAt = String(r.completedAt).slice(0, 10);
  }
  return { state, lastAt };
}

// Picks the due date. Sundays are off: a Sunday moves back to Saturday for gaps of 3 days or more
// (reviewing early is safer) and forward to Monday for shorter ones. Gaps of a week or more may move
// one day to the lightest nearby day. `load` = { 'YYYY-MM-DD': reviews already due that day }.
export function placeDue(completedAt, interval, { load = {}, boardDate = '' } = {}) {
  const from = String(completedAt).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return '';
  const gap = Math.max(1, Math.round(interval) || 1);
  let day = addCalendarDays(from, gap);
  if (isSunday(day)) day = addCalendarDays(day, gap >= 3 ? -1 : 1);
  const min = addCalendarDays(from, 1), ok = d => !isSunday(d) && d >= min && (!boardDate || d < boardDate);
  if (gap >= 7) {
    let best = day, bestLoad = load[day] || 0;
    for (const d of [addCalendarDays(day, -1), addCalendarDays(day, 1)]) if (ok(d) && (load[d] || 0) < bestLoad) { best = d; bestLoad = load[d] || 0; }
    day = best;
  }
  if (boardDate && day >= boardDate) day = addCalendarDays(boardDate, -1);
  return day;
}

// The whole step used when a review is saved.
export function completeRecall({ prior = [], all = [], completedAt, band, trackerMastery = null, quizAccuracy = null, cfg, boardDate = '', load = {} }) {
  const c = normRecallCfg(cfg), board = boardDate || c.boardDefault;
  const { state, lastAt } = replaySched(prior, c);
  const ef = evidenceFactor(trackerMastery, quizAccuracy), tf = tuneFactor(all, c);
  const left = board ? daysBetween(completedAt, board) : null;
  const cap = left != null && left > 0 ? Math.max(1, Math.floor(left / 2)) : null;
  const sched = advance(state, band, { cfg: c, gap: lastAt ? daysBetween(lastAt, completedAt) : null, evidenceFactor: ef, tuneFactor: tf, cap });
  return { sched, nextDue: placeDue(completedAt, sched.interval, { load, boardDate: left != null && left > 0 ? board : '' }), evidenceFactor: ef, tuneFactor: tf, cap };
}

// Mastered = the last two reviews were both Got it.
export function isMastered(history) {
  const done = (history || []).filter(r => r && r.status === 'completed')
    .sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)) || String(a.createdAt).localeCompare(String(b.createdAt)));
  return done.length >= 2 && done.slice(-2).every(r => bandOfRecall(r) === 'got-it');
}

// One due date per topic: the latest completed review's next date, or the first review scheduled when a
// plan item was ticked. recalls: all recall records. progress: { topicId: record }.
export function dueByTopic(recalls, progress = {}) {
  const newer = (a, b) => !b || String(a.completedAt).localeCompare(String(b.completedAt)) > 0
    || (String(a.completedAt) === String(b.completedAt) && String(a.createdAt || '').localeCompare(String(b.createdAt || '')) > 0);
  const latest = new Map();
  for (const r of recalls || []) {
    if (!r || r.status !== 'completed' || !r.nextDue) continue;
    if (newer(r, latest.get(r.topicId))) latest.set(r.topicId, r);
  }
  const out = new Map();
  for (const [topicId, r] of latest) out.set(topicId, { topicId, due: r.nextDue, completedAt: r.completedAt || '', sched: r.sched || null, band: bandOfRecall(r), first: false });
  for (const [topicId, p] of Object.entries(progress || {})) {
    const doneAny = (recalls || []).some(r => r && r.topicId === topicId && r.status === 'completed');
    if (!out.has(topicId) && !doneAny && p && /^\d{4}-\d{2}-\d{2}$/.test(String(p.firstRecallDue || ''))) out.set(topicId, { topicId, due: p.firstRecallDue, completedAt: '', sched: null, band: '', first: true });
  }
  return out;
}

// When the plan has to choose: how late, relative to its own gap, then lapses, then how weak the last result was.
export function reviewPriority({ due, today, interval = 7, lapses = 0, band = '' }) {
  const late = Math.max(0, daysBetween(due, today));
  return Math.round(((late + 1) / Math.max(1, interval) + 0.25 * lapses + (band === 'weak' ? 0.5 : band === 'close' ? 0.2 : 0)) * 1000) / 1000;
}

// Review time already scheduled, in `weeks` windows of seven days from `start`.
// Anything already overdue is counted in the first window. Dates that will be scheduled after your next reviews are not guessed.
export function reviewForecast({ dues = [], perMin = 30, start, weeks = 8 }) {
  const out = Array.from({ length: weeks }, (_, i) => ({ from: addCalendarDays(start, i * 7), to: addCalendarDays(start, i * 7 + 6), count: 0, minutes: 0 }));
  for (const d of dues) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) continue;
    const idx = Math.max(0, Math.floor(daysBetween(start, d) / 7));
    if (idx < weeks) { out[idx].count += 1; out[idx].minutes += perMin; }
  }
  return out;
}
