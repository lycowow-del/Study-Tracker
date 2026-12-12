// Pure analytics engine (no DOM or IndexedDB). Formulas are those approved for Package 6 (P6-D1 to P6-D6).
import { todayNum, selfRollup, localISO } from './model.js';
import { isDate } from './sprint2.js';
export const DEFAULT_ANALYTICS = { halfLifeDays: 60, repeatFactor: 0.5, masteryQ: 20, masteryA: 2, retentionDays: 14, retentionMinQ: 5, recentDays: 30, selfWeight: 3 };
// A 1-10 self-rating is evidence at a discount: it weighs like this many questions, so it moves the
// score without ever being counted as questions, and measured results still outrank it.
export const SELF_WEIGHT = 3;
const DAY = 864e5;
const localDateOf = value => {
  const s = String(value || '');
  if (isDate(s)) return s;
  const d = new Date(s);
  return Number.isFinite(d.getTime()) ? localISO(d) : null;
};
export const dayNum = d => { const s = String(d ?? ''); if (!isDate(s)) return NaN; const t = Date.parse(s + 'T00:00:00Z'); return Number.isFinite(t) ? Math.floor(t / DAY) : NaN; };
// An invalid or missing date is treated as today, so it can never turn a score into NaN or a false Weak label.
export const ageDays = (date, now) => { const n = dayNum(date); return Number.isFinite(n) ? Math.max(0, todayNum(now) - n) : 0; };
// weight factor of one item = attempt factor x 0.5^(age / half-life); multiply by questions for its full weight
export const factor = (it, c, now) => (it.attempt === 'repeat' ? c.repeatFactor : 1) * Math.pow(0.5, ageDays(it.date, now) / c.halfLifeDays);
const sum = (a, f) => a.reduce((x, i) => x + f(i), 0);
const pct = (n, d) => d > 0 ? 100 * n / d : null;

// Evidence = count-based assessment rows + the 1-10 self-rating. Screening quiz scores are no longer
// used: the Sprint 6 screening page records confidence only, so any correct/total kept from older
// versions stays in storage but never reaches a score. Percent-only rows (n unknown) are excluded.
// Ratings are recorded per subtopic row, so when the node tree is available they are rolled up to
// the chapter that Analytics, the Planner and the Command Center work in. One rating per chapter is
// used, the average of the rows rated inside it, so a chapter is never counted twice.
export function buildEvidence({ assessments, rows, progress, prog, nodes, skipTypes = new Set(), cA = DEFAULT_ANALYTICS }) {
  const A = new Map(assessments.filter(a => !a.removedAt && !skipTypes.has(a.typeId)).map(a => [a.id, a]));
  const items = [], excluded = {};
  const W = Number(cA.selfWeight) > 0 ? Number(cA.selfWeight) : SELF_WEIGHT;
  const all = Array.isArray(progress) ? progress : Object.values(progress || prog || {});
  const P = Array.isArray(nodes) && nodes.length
    ? [...selfRollup(nodes, all)].map(([id, a]) => ({ id, self: a.avg, updatedAt: a.updatedAt }))
    : all;
  for (const p of P) {
    const v = Number(p && p.self), rating = Number.isFinite(v) && v >= 1 && v <= 10 ? v : null;
    if (rating == null) continue;
    items.push({ groupId: p.id, source: 'self:' + p.id, kind: 'self', subject: '', date: localDateOf(p.updatedAt), attempt: 'first', correct: W * rating / 10, total: W, unanswered: 0, difficulty: '', typeId: '', rating });
  }
  for (const w of rows) {
    const a = A.get(w.assessmentId); if (!a) continue;
    if (!isDate(String(a.date || ''))) continue;
    if (w.mode === 'pct') { excluded[w.groupId] = (excluded[w.groupId] || 0) + 1; continue; }
    items.push({ groupId: w.groupId, source: 'a:' + a.id, kind: 'assessment', subject: a.subject, date: a.date, attempt: a.attemptKind === 'repeat' ? 'repeat' : 'first', correct: w.correct, total: w.total, unanswered: w.unanswered || 0, difficulty: a.difficulty || '', typeId: a.typeId || '' });
  }
  return { items, excluded };
}
// Bands come from the blended score, so a self-rating can make a subtopic Weak or Developing. Mastery
// still needs measured questions, and a self-only subtopic is never labelled Mastered.
export function classify(S, Q, A, cA, cS, hasSelf = false) {
  if (Q === 0 && !hasSelf) return { status: 'Too little evidence', sub: 'Not started' };
  if (S < cS.weakBelow) return { status: 'Weak', sub: '' };
  if (S < cS.strongFrom) return { status: 'Developing', sub: '' };
  if (Q >= cA.masteryQ && A >= cA.masteryA) return { status: 'Mastered', sub: '' };
  if (Q < cS.minQ) return { status: 'Too little evidence', sub: hasSelf ? 'Self-rated' : 'Tentative' };
  return { status: 'Too little evidence', sub: 'Strong so far' };
}
export function statsFor(items, cA, cS, now) {
  const measured = items.filter(i => i.kind !== 'self'), selfs = items.filter(i => i.kind === 'self');
  const Q = sum(measured, i => i.total), A = new Set(measured.map(i => i.source)).size;
  let wc = 0, wt = 0;
  for (const i of measured) { const f = factor(i, cA, now); wc += i.correct * f; wt += i.total * f; }
  // The self-rating keeps its own weight and never fades: it is your current judgement, not a result.
  for (const i of selfs) { wc += i.correct; wt += i.total; }
  const S = pct(wc, wt), asm = measured.filter(i => i.kind === 'assessment'), first = measured.filter(i => i.attempt === 'first'), recent = measured.filter(i => ageDays(i.date, now) <= cA.recentDays);
  // Mastery evidence is first attempts only: a repeat attempt may lift the score, but it is not new evidence.
  const Qm = sum(first, i => i.total), Am = new Set(first.map(i => i.source)).size;
  const rating = selfs.length ? selfs[selfs.length - 1].rating : null;
  return { Q, A, Qm, Am, S, self: rating, selfOnly: selfs.length > 0 && measured.length === 0,
    raw: pct(sum(measured, i => i.correct), Q), accuracy: pct(sum(asm, i => i.correct), sum(asm, i => i.total - i.unanswered)),
    unansweredRate: pct(sum(asm, i => i.unanswered), sum(asm, i => i.total)), firstAcc: pct(sum(first, i => i.correct), sum(first, i => i.total)),
    recent: pct(sum(recent, i => i.correct), sum(recent, i => i.total)), recentQ: sum(recent, i => i.total), lastDate: measured.reduce((m, i) => i.date > m ? i.date : m, ''), ...classify(S, Qm, Am, cA, cS, selfs.length > 0) };
}
// groups: [{group:{id}, topic, files, size}] from screenGroups(). difficulty filter keeps only assessment items with that rating.
export function analyze({ groups, items, excluded, cA, cS, now, difficulty = '' }) {
  const gs = new Set(groups.map(g => g.group.id));
  // A self-rating has no difficulty, so it stays available for uncovered subtopics when a filter is on.
  const use = items.filter(i => gs.has(i.groupId) && (!difficulty || i.kind === 'self' || (i.kind === 'assessment' && i.difficulty === difficulty)));
  const by = new Map(); for (const i of use) (by.get(i.groupId) || by.set(i.groupId, []).get(i.groupId)).push(i);
  const per = groups.map(g => ({ g, excluded: excluded[g.group.id] || 0, ...statsFor(by.get(g.group.id) || [], cA, cS, now) }));
  const counts = { Mastered: 0, Developing: 0, Weak: 0, 'Too little evidence': 0, notStarted: 0, tentative: 0, selfRated: 0, strongSoFar: 0 };
  for (const p of per) {
    counts[p.status]++;
    if (p.status === 'Too little evidence') { if (p.sub === 'Not started') counts.notStarted++; else if (p.sub === 'Tentative') counts.tentative++; else if (p.sub === 'Self-rated') counts.selfRated++; else counts.strongSoFar++; }
  }
  const selfRated = per.filter(p => p.self != null).length;
  return { per, counts, use, total: groups.length, selfRated,
    screeningExcluded: 0,
    excludedPct: Object.entries(excluded).filter(([k]) => gs.has(k)).reduce((a, [, n]) => a + n, 0) };
}
// Question-weighted comparison of assessments by any key (type, difficulty). Raw, not faded.
export function bucket(items, keyFn) {
  const m = new Map();
  for (const i of items.filter(i => i.kind === 'assessment')) { const k = keyFn(i); (m.get(k) || m.set(k, []).get(k)).push(i); }
  return [...m].map(([key, a]) => { const f = a.filter(i => i.attempt === 'first');
    return { key, Q: sum(a, i => i.total), n: new Set(a.map(i => i.source)).size, score: pct(sum(a, i => i.correct), sum(a, i => i.total)),
      accuracy: pct(sum(a, i => i.correct), sum(a, i => i.total - i.unanswered)), first: pct(sum(f, i => i.correct), sum(f, i => i.total)) }; });
}
export function nextAction(p, cA, cS, now, ticked) {
  const Qm = p.Qm ?? p.Q, Am = p.Am ?? p.A;
  if (p.status === 'Weak') return `Review ${p.g.size} notes files (${ticked} ticked), practice, then retest`;
  if (p.status === 'Developing') return `Practice, then retest after at least ${cA.retentionDays} days`;
  if (p.sub === 'Self-rated') return `You rated this ${+Number(p.self).toFixed(2)}/10. Sit a short quiz on it when you can to confirm`;
  if (p.status === 'Mastered') { const age = ageDays(p.lastDate, now); return age > cA.recentDays ? `Retention check due: last evidence ${age} days ago` : 'Maintain; retest later to confirm retention'; }
  if (p.sub === 'Strong so far') return `Strong so far. Log about ${Math.max(0, cA.masteryQ - Qm)} more questions and ${Math.max(0, cA.masteryA - Am)} more assessment(s) to confirm mastery`;
  return `Log an assessment covering this subtopic (about ${Math.max(0, cS.minQ - Qm)} more questions for a usable score)`;
}

// ---- Package 6B ----
// One point per source (screening round or assessment): question-weighted score over its count-based rows.
// One point per assessment. Screening rounds are no longer sources: their quiz scores are not used.
export function buildSources({ assessments, rows, subject, skipTypes = new Set() }) {
  const out = [];
  const by = new Map();
  for (const w of rows) if (w.mode !== 'pct') (by.get(w.assessmentId) || by.set(w.assessmentId, []).get(w.assessmentId)).push(w);
  for (const a of assessments) {
    if (a.removedAt || a.subject !== subject || skipTypes.has(a.typeId) || !isDate(String(a.date || ''))) continue;
    const rs = by.get(a.id) || [], T = sum(rs, w => w.total), C = sum(rs, w => w.correct);
    if (T > 0) out.push({ id: 'a:' + a.id, kind: 'assessment', name: a.name, date: a.date, attempt: a.attemptKind === 'repeat' ? 'repeat' : 'first', correct: C, total: T, score: pct(C, T), expected: a.expected ?? null, difficulty: a.difficulty || '', errorCounts: a.errorCounts || {}, missed: T - C });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || x.name.localeCompare(y.name));
}
export function linreg(pts) {
  const n = pts.length; if (n < 2) return null;
  const mx = sum(pts, p => p.x) / n, my = sum(pts, p => p.y) / n, sxx = sum(pts, p => (p.x - mx) ** 2);
  if (sxx === 0) return null;
  const slope = sum(pts, p => (p.x - mx) * (p.y - my)) / sxx;
  return { slope, intercept: my - slope * mx };
}
const firstAssessments = src => src.filter(s => s.kind === 'assessment' && s.attempt === 'first');
// Slope of first-attempt assessment scores (points per 30 days); needs 4+ results spanning 14+ days.
export function velocity(src, strongFrom, target, now) {
  const fa = firstAssessments(src).filter(s => isDate(String(s.date || '')));
  if (fa.length < 4) return { ok: false, reason: `Needs at least 4 first-attempt assessments (you have ${fa.length}).` };
  const d0 = dayNum(fa[0].date), span = dayNum(fa[fa.length - 1].date) - d0;
  if (span < 14) return { ok: false, reason: `Needs results spanning at least 14 days (yours span ${span}).` };
  const reg = linreg(fa.map(s => ({ x: dayNum(s.date) - d0, y: s.score })));
  if (!reg) return { ok: false, reason: 'Not enough variation in dates.' };
  const current = sum(fa.slice(-3), s => s.score) / 3;
  let needed = null;
  if (isDate(String(target || ''))) { const left = dayNum(target) - todayNum(now); needed = left > 0 ? Math.max(0, strongFrom - current) / left * 30 : 'passed'; }
  return { ok: true, per30: reg.slope * 30, n: fa.length, span, current, needed };
}
export function consistency(src) {
  const fa = firstAssessments(src).slice(-5);
  if (fa.length < 3) return { ok: false, reason: `Needs at least 3 first-attempt assessments (you have ${fa.length}).` };
  const m = sum(fa, s => s.score) / fa.length;
  return { ok: true, n: fa.length, mean: m, sd: Math.sqrt(sum(fa, s => (s.score - m) ** 2) / (fa.length - 1)), min: Math.min(...fa.map(s => s.score)), max: Math.max(...fa.map(s => s.score)) };
}
// Per subtopic: the latest result compared with the most recent earlier result at least `retentionDays` before it.
export function retentionPairs(items, groups, cA) {
  const by = new Map(); for (const i of items) (by.get(i.groupId) || by.set(i.groupId, []).get(i.groupId)).push(i);
  const out = [];
  for (const g of groups) {
    const its = (by.get(g.group.id) || []).filter(i => i.total >= cA.retentionMinQ && isDate(String(i.date || ''))).sort((a, b) => a.date.localeCompare(b.date));
    for (let j = its.length - 1; j >= 0; j--) {
      const L = its[j], E = its.slice(0, j).reverse().find(e => dayNum(L.date) - dayNum(e.date) >= cA.retentionDays);
      if (E) { const before = pct(E.correct, E.total), after = pct(L.correct, L.total); out.push({ g, earlier: E, later: L, gap: dayNum(L.date) - dayNum(E.date), before, after, change: after - before }); break; }
    }
  }
  return out;
}
export const retentionSummary = pairs => ({ n: pairs.length, mean: pairs.length ? sum(pairs, p => p.change) / pairs.length : null, improved: pairs.filter(p => p.change > 0).length, declined: pairs.filter(p => p.change < 0).length });
// Actual minus expected score, first-attempt assessments only (expected is entered before checking answers).
export function calibration(src) {
  const list = firstAssessments(src).filter(s => s.expected != null).map(s => ({ ...s, gap: s.score - s.expected }));
  if (list.length < 3) return { ok: false, reason: `Needs at least 3 first-attempt assessments with an expected score (you have ${list.length}).`, list };
  return { ok: true, n: list.length, mean: sum(list, x => x.gap) / list.length, list };
}
export function errorShare(src, cats) {
  const tot = {}; let cat = 0, missed = 0, n = 0;
  for (const s of src) {
    if (s.kind !== 'assessment') continue;
    const e = Object.entries(s.errorCounts || {}); if (!e.length) continue;
    n++; missed += s.missed; for (const [k, v] of e) { tot[k] = (tot[k] || 0) + v; cat += v; }
  }
  return { n, categorized: cat, missed, rows: Object.entries(tot).map(([id, count]) => ({ id, name: (cats.find(c => c.id === id) || { name: '(removed category)' }).name, count, share: 100 * count / cat })).sort((a, b) => b.count - a.count) };
}
