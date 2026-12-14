// Pure INTEG day rules (no DOM or IndexedDB). Package 4.3.
// One subject a day, chosen by need instead of a rotation:
//   1. class today            -> study the class topic the same day
//   2. class yesterday        -> reinforce it the day after class
//   3. class tomorrow         -> prepare
//   4. nearest INTEG assessment
//   5. weakest tracker mastery
// A subject with no open topic is skipped. A day with no free time uses no turn, because each day is
// chosen on its own. Due recalls take their minutes first, then new topics fill the rest.
import { addDays, weekdayOf, allocateDay, classHoursOn } from './planner.js';

const step5 = n => Math.max(5, Math.round(n / 5) * 5);
const classOn = (date, subject, classes = [], term = null) => {
  if (term && ((term.start && date < term.start) || (term.end && date > term.end))) return false;
  const dow = weekdayOf(date);
  return (classes || []).some(c => c.subject === subject && Number(c.day) === dow);
};
const daysToAssessment = (date, subject, assessments = []) => {
  let best = null;
  for (const a of assessments) {
    if (!a || a.subject !== subject || !/^\d{4}-\d{2}-\d{2}$/.test(String(a.date || ''))) continue;
    if (a.date < date) continue;
    const gap = Math.round((Date.parse(a.date + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 864e5);
    if (best == null || gap < best) best = gap;
  }
  return best;
};
const gapDays = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 864e5);

// Why this subject today, and how strongly. Higher score wins. Ties keep the caller's subject order.
export function subjectNeed({ date, subject, classes = [], term = null, assessments = [], mastery = null, lastStudied = '' }) {
  const m = Number.isFinite(mastery) ? mastery : null;
  let score = 0, reason = '';
  if (classOn(date, subject, classes, term)) { score = 100; reason = 'class today'; }
  else if (classOn(addDays(date, -1), subject, classes, term)) { score = 92; reason = 'reinforce after class'; }
  else if (classOn(addDays(date, 1), subject, classes, term)) { score = 88; reason = 'class tomorrow'; }
  const gap = daysToAssessment(date, subject, assessments);
  if (gap != null && gap <= 7) {
    const s = 84 - gap * 4;
    if (s > score) { score = s; reason = gap === 0 ? 'assessment today' : `assessment in ${gap} day${gap === 1 ? '' : 's'}`; }
  }
  const weak = 30 + (m == null ? 25 : (100 - m) * 0.4);
  if (weak > score) { score = weak; reason = m == null ? 'no result yet' : `weakest · ${Math.round(m)}%`; }
  if (lastStudied && /^\d{4}-\d{2}-\d{2}$/.test(lastStudied) && gapDays(lastStudied, date) >= 0 && gapDays(lastStudied, date) <= 2) score *= 0.7;
  return { subject, score, reason };
}

// Rank every subject that still has an open topic.
export function rankSubjectNeed({ date, subjects = [], topicsBySubject = {}, mastery = {}, classes = [], term = null, assessments = [], lastStudied = {} }) {
  return subjects
    .filter(id => (topicsBySubject[id] || []).some(t => t.status !== 'done'))
    .map((id, i) => ({ ...subjectNeed({ date, subject: id, classes, term, assessments, mastery: mastery[id], lastStudied: lastStudied[id] || '' }), order: i }))
    .sort((a, b) => b.score - a.score || a.order - b.order);
}

// Split `minutes` across `count` topics in 5-minute steps. The first topic takes the remainder.
export function topicShares(minutes, count) {
  const n = Math.max(1, Math.min(6, count));
  const base = Math.max(5, Math.floor(minutes / n / 5) * 5);
  const out = Array.from({ length: n }, () => base);
  out[0] += Math.max(0, minutes - base * n);
  return out;
}

// One day of INTEG work. `topicsBySubject` comes from the INTEG tracker, `recalls` is the due queue.
export function integDay({ date, cfg, classes = [], term = null, subjects = [], topicsBySubject = {}, mastery = {}, assessments = [], recalls = [], lastStudied = {}, used = new Set(), pick }) {
  const alloc = allocateDay({ cfg, date, classes, term });
  const base = { date, phase: alloc.phase, freeMin: alloc.freeMin, classMin: alloc.classMin, cpaleMin: alloc.cpaleTargetMin, integMin: alloc.integTargetMin, subject: '', reason: '', topics: [], recalls: [], totalMin: 0, note: '' };
  if (alloc.phase !== 'integ') return { ...base, note: 'INTEG is over. CPALE takes this day.' };
  if (alloc.freeMin === 0) return { ...base, note: weekdayOf(date) === 0 && cfg && cfg.sundaysOff ? 'Sunday is off.' : 'No study time after classes.' };
  if (alloc.integTargetMin < 5) return { ...base, note: 'Only the CPALE slice is planned today.' };
  const need = rankSubjectNeed({ date, subjects, topicsBySubject, mastery, classes, term, assessments, lastStudied });
  if (!need.length) return { ...base, note: 'No open INTEG topic. Add topics in the INTEG Tracker.' };
  // Take the best subject that still has an open topic this run, so a day never picks an empty subject.
  const free = id => (topicsBySubject[id] || []).filter(t => t.status !== 'done' && !used.has(t.id));
  const choice = need.find(x => free(x.subject).length) || need[0];
  const subject = choice.subject;
  const per = Math.max(5, Math.round(Number(cfg && cfg.reviewMinutes) || 30));
  // Reviews use up to half the block. A block that holds one whole review always gets one.
  const recallCap = Math.max(alloc.integTargetMin >= per ? 1 : 0, Math.floor(alloc.integTargetMin * 0.5 / per));
  const due = recalls.filter(r => r && r.status !== 'upcoming')
    // Ranked by how late each is for its own gap, then lapses and weak results (priority). Without it: overdue first, oldest first.
    .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0) || (a.status === b.status ? 0 : a.status === 'overdue' ? -1 : 1) || String(a.due).localeCompare(String(b.due)))
    .slice(0, recallCap)
    .map(r => ({ id: r.topicId || r.id, name: r.name || r.topicName || 'Recall', minutes: per, due: r.due || '', status: r.status || 'due' }));
  const recallMin = due.length * per;
  const studyMin = Math.max(0, alloc.integTargetMin - recallMin);
  if (studyMin < 5) return { ...base, subject, reason: choice.reason, recalls: due, totalMin: recallMin, note: 'Recalls use the whole INTEG block today.' };
  const open = free(subject);
  const count = Math.max(1, Math.min(6, Math.round(studyMin / Math.max(10, Number(cfg && cfg.topicMinutes) || 30))));
  const picked = typeof pick === 'function'
    ? pick(open, count, used).slice(0, count)
    : open.filter(t => !used.has(t.id)).slice(0, count);
  if (!picked.length) return { ...base, subject: due.length ? subject : '', reason: due.length ? choice.reason : '', recalls: due, totalMin: recallMin, note: 'Every open topic is already in this plan. Add topics, or tick some in the INTEG Tracker.' };
  const shares = topicShares(studyMin, picked.length);
  const topics = picked.map((t, i) => { used.add(t.id); return { id: t.id, name: t.name || String(t.id), minutes: shares[i], score: t.score }; });
  const totalMin = recallMin + topics.reduce((a, t) => a + t.minutes, 0);
  return { ...base, subject, reason: choice.reason, topics, recalls: due, totalMin, note: '' };
}

// A window of INTEG days. Returns the same day objects, in date order.
export function buildIntegDays({ start, horizon = 7, cfg, classes = [], term = null, subjects = [], topicsBySubject = {}, mastery = {}, assessments = [], recalls = [], lastStudied = {}, pick }) {
  const used = new Set(), follow = { ...lastStudied }, days = [];
  for (let i = 0; i < horizon; i++) {
    const day = integDay({ date: addDays(start, i), cfg, classes, term, subjects, topicsBySubject, mastery, assessments, recalls, lastStudied: follow, used, pick });
    // A subject studied today gives way to the others for the next two days, so the window stays varied.
    if (day.subject && day.topics.length) follow[day.subject] = day.date;
    days.push(day);
  }
  return days;
}

// Saved minutes against the day's free time. Used for the over-budget warning.
export function dayLoad({ date, cfg, classes = [], term = null, cpaleMin = 0, integMin = 0 }) {
  const alloc = allocateDay({ cfg, date, classes, term });
  const totalMin = Math.max(0, cpaleMin) + Math.max(0, integMin);
  return { date, freeMin: alloc.freeMin, totalMin, overMin: Math.max(0, totalMin - alloc.freeMin) };
}
