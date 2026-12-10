// Pure INTEG planning logic. Fills the hours left after classes and after the CPALE floor.
import { addDays, freeHours, integBudgetFor } from './planner.js';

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
export function buildIntegPlan({ start, horizon = 7, cfg, classes = [], term = null, subjects = [], scores = {}, order = [], mode = 'order', cpalePlan = [], now = '' }) {
  const ranked = rankSubjects({ subjects, scores, mode, order });
  const days = [], items = [];
  for (let i = 0; i < horizon; i++) {
    const date = addDays(start, i);
    const freeMin = Math.max(0, Math.round(freeHours(cfg, date, classes, term) * 60));
    const budget = Math.max(0, Math.round(integBudgetFor(cfg, date) * 60));
    const floor = Math.max(0, Math.round((cfg.cpaleFloor ?? 1.5) * 60));
    const used = cpalePlan.filter(p => p.date === date && !p.done).reduce((a, p) => a + (Number(p.minutes) || 0), 0);
    const room = used > 0 ? Math.max(0, Math.min(budget, freeMin - used)) : Math.max(0, Math.min(budget, freeMin - floor));
    const minutes = Math.floor(room / 5) * 5;
    const subject = ranked.length && minutes >= 5 ? ranked[i % ranked.length] : '';
    days.push({ date, freeMin, budget, floor, used, room, minutes, subject });
    if (subject) items.push({ id: `ip:${date}`, date, subject, minutes, kind: 'integ-plan', done: false, createdAt: now });
  }
  return { days, items, ranked };
}
