// Pure INTEG planning logic. Fills the hours left after classes and after the CPALE floor.
import { addDays, allocateDays } from './planner.js';
import { pickTopics } from './integ-topics.js';

// INTEG subjects in the user's order. Weakest mode sorts by the lowest logged average first.
export function rankSubjects({ subjects = [], scores = {}, mode = 'order', order = [] }) {
  const base = order.filter(id => subjects.includes(id));
  for (const id of subjects) if (!base.includes(id)) base.push(id);
  if (mode !== 'weakest') return base;
  return base.slice().sort((a, b) => (scores[a] ?? 101) - (scores[b] ?? 101) || base.indexOf(a) - base.indexOf(b));
}

// One subject a day keeps the focus. Minutes are whole 5-minute steps.
// A saved CPALE plan already reserved the INTEG budget, so its minutes are subtracted.
// With no CPALE plan, the CPALE floor is kept free.
// topicsBySubject: { FAR: [{id, name, score, status, review}] } from the INTEG tracker. Each day lists the weakest open
// topics for its subject, about 30 minutes each. `keep` holds items the user edited or ticked: their dates are left alone.
export const TOPIC_MIN = 30;
export function buildIntegPlan({ start, horizon = 7, cfg, classes = [], term = null, subjects = [], scores = {}, order = [], mode = 'order', cpalePlan = [], now = '', topicsBySubject = {}, keep = [] }) {
  const ranked = rankSubjects({ subjects, scores, mode, order });
  const days = [], items = [], used = new Set(), kept = new Set(keep.map(k => k.date));
  const dates = Array.from({ length: horizon }, (_, i) => addDays(start, i));
  const allocations = allocateDays({ cfg, dates, classes, term, cpalePlan });
  for (const k of keep) for (const t of k.topics || []) used.add(t.id);
  for (let i = 0; i < horizon; i++) {
    const date = dates[i];
    const alloc = allocations[i];
    const minutes = Math.floor(alloc.integTargetMin / 5) * 5;
    const isKept = kept.has(date);
    const subject = !isKept && ranked.length && minutes >= 5 ? ranked[i % ranked.length] : '';
    const picked = subject ? pickTopics(topicsBySubject[subject] || [], Math.min(4, Math.max(1, Math.round(minutes / TOPIC_MIN))), used) : [];
    picked.forEach(t => used.add(t.id));
    days.push({ date, freeMin: alloc.freeMin, budget: alloc.integRequestedMin, floor: alloc.cpaleFloorMin, used: alloc.cpalePlannedMin, room: alloc.integRoomMin, minutes, subject, overBudget: alloc.overBudget, shortfallMin: alloc.shortfallMin, kept: isKept, topics: picked.map(t => ({ id: t.id, name: t.name })) });
    if (subject) items.push({ id: `ip:${date}`, date, subject, minutes, kind: 'integ-plan', done: false, manual: false, topics: picked.map(t => ({ id: t.id, name: t.name })), createdAt: now });
  }
  return { days, items, ranked };
}
