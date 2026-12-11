// INTEG topic tracker: three study phases, weighted mastery and the review flag.
// Pure functions only (no DOM, no IndexedDB), so Node tests can use them.
// The user asked for quizzes only, one drill pass, and this weight split:
// Notes 20, Theory 30, Drills 50.
export const TRACK = 'integ';
export const PHASES = [['notes', 'Notes', 20], ['theory', 'Theory', 30], ['drills', 'Drills', 50]];
export const REVIEW_DAYS = 14;
export const CONF_LEVELS = ['Low', 'Medium', 'High'];

const isoDay = v => String(v || '').slice(0, 10);
const dayNum = s => Date.parse(s + 'T00:00:00Z') / 864e5;

// Booleans for every phase, so a half-written record can never leak an "undefined".
export function stagesOf(rec) {
  const s = (rec && rec.stages) || {}, out = {};
  for (const [k] of PHASES) out[k] = !!s[k];
  return out;
}
export const isComplete = rec => PHASES.every(([k]) => stagesOf(rec)[k]);
export const scoreOf = rec => PHASES.reduce((a, [k, , w]) => a + (stagesOf(rec)[k] ? w : 0), 0);

// One patch for one tick. `done` keeps the old boolean in sync for the shared progress store.
export function withStage(rec, key, on, now = new Date().toISOString()) {
  if (!PHASES.some(([k]) => k === key)) return { ...(rec || {}) };
  const base = rec && typeof rec === 'object' ? rec : {};
  const stages = { ...stagesOf(base), [key]: !!on };
  return { ...base, stages, done: PHASES.every(([k]) => stages[k]), updatedAt: now };
}

export function confidence(rec) {
  const v = Number(rec && rec.self);
  return Number.isInteger(v) && v >= 1 && v <= 10 ? v : null;
}
export const levelOf = v => (v == null ? '' : v <= 4 ? 'Low' : v <= 7 ? 'Medium' : 'High');
export function lastWorked(rec) {
  const a = isoDay(rec && rec.updatedAt), b = isoDay(rec && rec.discussedOn);
  return a > b ? a : b;
}

// Flag a topic when confidence is Low, or when it was last touched more than 14 days ago.
// A finished topic is not flagged: it has all three phases.
export function needsReview(rec, todayISO, days = REVIEW_DAYS) {
  if (!rec || isComplete(rec)) return false;
  const conf = confidence(rec);
  if (conf != null && conf <= 4) return true;
  const last = lastWorked(rec);
  if (!last) return false;
  return dayNum(todayISO) - dayNum(last) > days;
}

// Pasted list -> clean topic names, one per line. Duplicates inside the paste are dropped.
export function parseTopicNames(text) {
  const seen = new Set(), out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const name = raw.replace(/\s+/g, ' ').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

// Weighted mastery across topics, plus one count per phase.
export function summarize(topicIds, prog, todayISO, days = REVIEW_DAYS) {
  const ids = topicIds || [], p = prog || {};
  const recs = ids.map(id => p[id] || null);
  const total = ids.length;
  const phases = {};
  for (const [k, name, weight] of PHASES) {
    const done = recs.filter(r => stagesOf(r)[k]).length;
    phases[k] = { name, weight, done, pct: total ? 100 * done / total : 0 };
  }
  return {
    total,
    covered: recs.filter(isComplete).length,
    mastery: total ? recs.reduce((a, r) => a + scoreOf(r), 0) / total : 0,
    phases,
    review: recs.filter(r => needsReview(r, todayISO, days)).length
  };
}
