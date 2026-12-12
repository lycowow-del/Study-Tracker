// Pure shared-task logic (no DOM or IndexedDB). Release B of Phase 3.5.
// One task record feeds the to-do list, the calendar and the planner.
import { isDate } from './sprint2.js';
export const KIND_NAMES = { cpale: 'CPALE', integ: 'INTEG', personal: 'Personal' };
export const KINDS = Object.keys(KIND_NAMES);
export const VIEWS = [['open', 'Open'], ['today', 'Today'], ['overdue', 'Overdue'], ['done', 'Done'], ['all', 'All']];
export function normTask(t, id = '') {
  const o = t && typeof t === 'object' ? t : {};
  return {
    id: String(o.id || id || ''), title: String(o.title || '').trim(), subject: String(o.subject || ''),
    kind: KINDS.includes(o.kind) ? o.kind : 'cpale', due: isDate(o.due) ? o.due : '',
    minutes: Math.max(0, Number(o.minutes) || 0), done: !!o.done, notes: String(o.notes || ''),
    createdAt: o.createdAt || '', removedAt: o.removedAt || null
  };
}
export const isOverdue = (t, today) => !t.done && !!t.due && t.due < today;
export const isToday = (t, today) => !!t.due && t.due === today;
export function filterTasks(tasks, { view = 'open', subject = '', today = '' } = {}) {
  return tasks.filter(t => !t.removedAt && (!subject || t.subject === subject)).filter(t => {
    if (view === 'open') return !t.done;
    if (view === 'today') return !t.done && isToday(t, today);
    if (view === 'overdue') return isOverdue(t, today);
    if (view === 'done') return t.done;
    return true;
  }).sort((a, b) => Number(a.done) - Number(b.done) || (a.due || '9999').localeCompare(b.due || '9999') || String(a.createdAt).localeCompare(String(b.createdAt)));
}
export const counts = (tasks, today) => ({
  open: tasks.filter(t => !t.removedAt && !t.done).length,
  today: tasks.filter(t => !t.removedAt && !t.done && isToday(t, today)).length,
  overdue: tasks.filter(t => !t.removedAt && isOverdue(t, today)).length
});
// One merge rule for the calendar and the planner.
export function taskEntry(t) {
  return { type: 'task', key: 't:' + t.id, date: t.due, title: t.title, subject: t.subject, kind: t.kind, done: t.done, minutes: t.minutes };
}
export function inTerm(date, term) {
  if (!term) return true;
  if (term.start && date < term.start) return false;
  if (term.end && date > term.end) return false;
  return true;
}
// A weekly class becomes one entry on every matching date inside the range and the term.
// These are date-only ISO values. UTC arithmetic is deliberate: local conversion shifts days in UTC+8.
const utcISODate = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
export function classEntries(classes, from, to, term) {
  if (!isDate(from) || !isDate(to) || from > to) return [];
  const out = [], step = 864e5;
  for (let d = Date.parse(from + 'T00:00:00Z'); ; d += step) {
    const date = utcISODate(d);
    if (date > to) break;
    if (!inTerm(date, term)) continue;
    const day = new Date(d).getUTCDay();
    for (const c of classes) if (Number(c.day) === day) out.push({ type: 'class', key: `c:${c.id}:${date}`, date, title: c.subject + ' class', subject: c.subject, start: c.start, end: c.end, room: c.room || '' });
  }
  return out;
}
export const DATE_STEP = 864e5;
export function rangeDates(from, to) {
  if (!isDate(from) || !isDate(to) || from > to) return [];
  const out = [];
  for (let d = Date.parse(from + 'T00:00:00Z'); out.length < 400; d += DATE_STEP) {
    const date = utcISODate(d);
    if (date > to) break;
    out.push(date);
  }
  return out;
}
