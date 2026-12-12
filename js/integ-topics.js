// INTEG topic tracker: editable study phases, weighted mastery and the review flag.
// Pure functions only (no DOM, no IndexedDB), so Node tests can use them.
// Phases are per subject: each has an id, a name and a weight. A topic's score is the weight of the
// ticked phases over the total weight, so it stays a true percentage even if the weights do not add to 100.
import { nodeTrack } from './model.js';
export const TRACK = 'integ';
export const DEFAULT_PHASES = [['notes', 'Notes', 20], ['theory', 'Theory', 30], ['drills', 'Drills', 50]];
export const PHASES = DEFAULT_PHASES; // kept so older imports still work
export const REVIEW_DAYS = 14;
export const CONF_LEVELS = ['Low', 'Medium', 'High'];
export const OPTIONAL_COLS = [['discussed', 'Discussed'], ['conf', 'Confidence'], ['review', 'Review']];

const isoDay = v => String(v || '').slice(0, 10);
const dayNum = s => Date.parse(s + 'T00:00:00Z') / 864e5;
const r1 = n => Math.round(n * 10) / 10;

// ---- phase configuration ----
export const defaultPhases = () => DEFAULT_PHASES.map(([id, name, weight]) => ({ id, name, weight }));
// A saved list may be partly edited. Keep valid rows, never return an empty list.
export function normPhases(list) {
  const seen = new Set(), out = [];
  for (const p of Array.isArray(list) ? list : []) {
    const id = String((p && p.id) || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const w = Number(p.weight);
    out.push({ id, name: String(p.name || '').trim() || 'Phase', weight: Number.isFinite(w) ? Math.min(100, Math.max(0, w)) : 0 });
  }
  return out.length ? out : defaultPhases();
}
export const phasesFor = (cfg, subject) => normPhases(cfg && cfg.bySubject && cfg.bySubject[subject]);
export const weightTotal = phases => r1(phases.reduce((a, p) => a + p.weight, 0));
// Rescale so the weights add to 100, keeping their proportions (rounded to whole points, remainder on the largest).
export function balanceWeights(phases) {
  const t = phases.reduce((a, p) => a + p.weight, 0);
  if (!phases.length) return phases;
  if (t <= 0) { const e = Math.floor(100 / phases.length); return phases.map((p, i) => ({ ...p, weight: i === 0 ? 100 - e * (phases.length - 1) : e })); }
  const out = phases.map(p => ({ ...p, weight: Math.round(100 * p.weight / t) }));
  const diff = 100 - out.reduce((a, p) => a + p.weight, 0);
  const big = out.reduce((m, p, i) => (p.weight > out[m].weight ? i : m), 0);
  out[big].weight += diff;
  return out;
}
export const newPhaseId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);

// ---- one topic ----
// Booleans for every phase, so a half-written record can never leak an "undefined".
export function stagesOf(rec, phases = defaultPhases()) {
  const s = (rec && rec.stages) || {}, out = {};
  for (const p of phases) out[p.id] = !!s[p.id];
  return out;
}
export const isComplete = (rec, phases = defaultPhases()) => phases.length > 0 && phases.every(p => stagesOf(rec, phases)[p.id]);
export function scoreOf(rec, phases = defaultPhases()) {
  const t = phases.reduce((a, p) => a + p.weight, 0), s = stagesOf(rec, phases);
  if (t <= 0) return isComplete(rec, phases) ? 100 : 0;
  return r1(100 * phases.reduce((a, p) => a + (s[p.id] ? p.weight : 0), 0) / t);
}
// One patch for one tick. `done` keeps the old boolean in sync for the shared progress store.
export function withStage(rec, key, on, phases = defaultPhases(), now = new Date().toISOString()) {
  if (!phases.some(p => p.id === key)) return { ...(rec || {}) };
  const base = rec && typeof rec === 'object' ? rec : {};
  const stages = { ...(base.stages || {}), ...stagesOf(base, phases), [key]: !!on };
  return { ...base, stages, done: phases.every(p => stages[p.id]), updatedAt: now };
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
// A finished topic is not flagged: it has every phase.
export function needsReview(rec, todayISO, days = REVIEW_DAYS, phases = defaultPhases()) {
  if (!rec || isComplete(rec, phases)) return false;
  const conf = confidence(rec);
  if (conf != null && conf <= 4) return true;
  const last = lastWorked(rec);
  if (!last) return false;
  return dayNum(todayISO) - dayNum(last) > days;
}
export function reviewReason(rec, todayISO, days = REVIEW_DAYS, phases = defaultPhases()) {
  if (!needsReview(rec, todayISO, days, phases)) return '';
  const conf = confidence(rec);
  return conf != null && conf <= 4 ? 'Low confidence' : `Idle ${days}+ days`;
}
export function statusOf(rec, phases = defaultPhases()) {
  const s = scoreOf(rec, phases);
  return isComplete(rec, phases) ? 'done' : s > 0 ? 'progress' : 'new';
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
export function summarize(topicIds, prog, todayISO, days = REVIEW_DAYS, phases = defaultPhases()) {
  const ids = topicIds || [], p = prog || {};
  const recs = ids.map(id => p[id] || null);
  const total = ids.length;
  const byPhase = {};
  for (const ph of phases) {
    const done = recs.filter(r => stagesOf(r, phases)[ph.id]).length;
    byPhase[ph.id] = { name: ph.name, weight: ph.weight, done, pct: total ? 100 * done / total : 0 };
  }
  return {
    total,
    covered: recs.filter(r => isComplete(r, phases)).length,
    mastery: total ? recs.reduce((a, r) => a + scoreOf(r, phases), 0) / total : 0,
    phases: byPhase,
    review: recs.filter(r => needsReview(r, todayISO, days, phases)).length,
    touched: recs.filter(r => scoreOf(r, phases) > 0).length
  };
}

// ---- INTEG topics of one subject, with scores. Used by the tracker, the plan and Analytics. ----
export function integTopics(nodes, prog, subject, phases = defaultPhases(), todayISO = '') {
  return (nodes || []).filter(n => n.subject === subject && nodeTrack(n) === TRACK && n.kind === 'file' && !n.removedAt)
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map(n => { const rec = (prog || {})[n.id] || null; return { id: n.id, name: n.name, score: scoreOf(rec, phases), status: statusOf(rec, phases), review: todayISO ? needsReview(rec, todayISO, REVIEW_DAYS, phases) : false, conf: confidence(rec) }; });
}
export const subjectMastery = topics => (topics.length ? r1(topics.reduce((a, t) => a + t.score, 0) / topics.length) : null);

// Topic names are the bridge between the CPALE syllabus and the INTEG tracker, so match them loosely.
export const normName = s => String(s || '').toLowerCase().replace(/^[\s\d.·:)-]+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
// groups: [{ name, S, files: [{name}] }] from Analytics. Returns matched rows and unmatched INTEG topics.
export function matchTopics(groups, topics) {
  const rows = [], used = new Set();
  for (const g of groups) {
    const keys = new Set([normName(g.name), ...(g.files || []).map(f => normName(f.name))].filter(Boolean));
    const hits = topics.filter(t => keys.has(normName(t.name)));
    if (!hits.length) continue;
    hits.forEach(t => used.add(t.id));
    const integ = r1(hits.reduce((a, t) => a + t.score, 0) / hits.length);
    rows.push({ id: g.catalogId || '', name: g.name, cpale: g.S == null ? null : g.S, integ, combined: g.S == null ? integ : r1((g.S + integ) / 2), n: hits.length });
  }
  return { rows, unmatched: topics.filter(t => !used.has(t.id)) };
}

// Plan helper: the next `count` topics to study, weakest first, skipping finished ones and anything already
// planned in this run. A topic's score is the ranking, so the plan follows the tracker.
export function pickTopics(topics, count, used = new Set()) {
  const open = topics.filter(t => t.status !== 'done' && !used.has(t.id))
    .sort((a, b) => (b.review - a.review) || (a.score - b.score) || topics.indexOf(a) - topics.indexOf(b));
  return open.slice(0, Math.max(0, count));
}
