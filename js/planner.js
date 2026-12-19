// Pure planning logic (no DOM or IndexedDB). Package 9.
// Rule since 0.41.0: one allocation for both tracks. INTEG has the first claim until its end date;
// CPALE keeps a small daily slice. After the end date CPALE takes everything. Old plans never reserve
// hours, so re-planning always starts from your free time.
import { tosFactor } from './sprint2.js';
import { hoursOf } from './integ.js';
export const STUDY_ACTIVITIES = ['Made notes', 'Reviewed notes', 'Lecture / reading', 'Practice questions', 'Assessment', 'Other'];
// Clock helpers. Times are 'HH:MM' strings in storage and minutes from midnight in calculations.
export const toMin = v => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v == null ? '' : v)); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : NaN; };
export const toHHMM = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(Math.round(n) % 60).padStart(2, '0')}`;
const isHM = v => Number.isFinite(toMin(v));
const pad5 = v => toHHMM(toMin(v));
// When you study each day, Sunday first. Studying stops after your last class of the day (see noStudyAfterClass).
export const DEFAULT_WINDOWS = [
  { on: false, start: '10:00', end: '19:00' }, { on: true, start: '10:00', end: '19:00' }, { on: true, start: '10:00', end: '19:00' },
  { on: true, start: '10:00', end: '19:00' }, { on: true, start: '08:00', end: '19:00' }, { on: true, start: '10:00', end: '19:00' }, { on: true, start: '10:00', end: '19:00' }
];
export function normWindows(value) {
  return DEFAULT_WINDOWS.map((def, i) => {
    const w = (Array.isArray(value) && value[i]) || {};
    let start = isHM(w.start) ? pad5(w.start) : def.start, end = isHM(w.end) ? pad5(w.end) : def.end;
    if (toMin(end) - toMin(start) < 60) { start = def.start; end = def.end; }
    return { on: w.on === undefined ? def.on : w.on === true, start, end };
  });
}
// hours[getDay()]: index 0 = Sunday. Sunday is 0 by default (day off). Legacy split keys are kept so
// older saved settings load without a migration; the planner no longer reads them.
export const DEFAULT_PLAN = { hours: [0, 3, 3, 3, 3, 3, 4], sundaysOff: true, windows: DEFAULT_WINDOWS, lunchStart: '12:00', lunchMin: 60, breakMin: 15, bufferMin: 30, afterClassMin: 15, noStudyAfterClass: true, maxBlockMin: 150, minBlockMin: 30, minStudyMin: 30, coverageDays: 6, cpaleMinFree: 180, integEnd: '', cpaleFloor: 1, cpaleMinWeekly: 5, reviewMinutes: 30, reviewMinutesSet: false, gotIt: 90, closeLine: 85, recallMinQ: 10, recallTune: true, topicMinutes: 30, blockDays: 3, focus: 3, integBudget: 2, integOverrides: {}, splitMode: 'auto', cpaleManual: [1, 1, 1, 1, 1, 1, 1], integManual: [1, 1, 1, 1, 1, 1, 1] };
const DAY = 864e5;

const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const clampNum = (v, min, max, fallback) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
const weekHours = values => Array.from({ length: 7 }, (_, i) => { const n = Number(values && values[i]); return Number.isFinite(n) ? Math.min(16, Math.max(0, n)) : 0; });
export function normPlanCfg(value = {}) {
  const cfg = { ...DEFAULT_PLAN, ...(value || {}) };
  return { ...cfg,
    hours: Array.isArray(value && value.hours) ? weekHours(value.hours) : [...DEFAULT_PLAN.hours],
    sundaysOff: cfg.sundaysOff !== false,
    integEnd: isDay(cfg.integEnd) ? cfg.integEnd : '',
    windows: normWindows(value && value.windows),
    lunchStart: isHM(cfg.lunchStart) ? pad5(cfg.lunchStart) : '12:00',
    lunchMin: Math.round(clampNum(cfg.lunchMin, 0, 180, 60) / 15) * 15,
    breakMin: Math.round(clampNum(cfg.breakMin, 0, 60, 15) / 15) * 15,
    bufferMin: Math.round(clampNum(cfg.bufferMin, 0, 120, 30) / 15) * 15,
    afterClassMin: Math.round(clampNum(cfg.afterClassMin, 0, 60, 15) / 15) * 15,
    noStudyAfterClass: cfg.noStudyAfterClass !== false,
    maxBlockMin: Math.round(clampNum(cfg.maxBlockMin, 60, 240, 150) / 15) * 15,
    minBlockMin: Math.round(clampNum(cfg.minBlockMin, 15, 120, 30) / 15) * 15,
    minStudyMin: Math.round(clampNum(cfg.minStudyMin, 15, 120, 30) / 15) * 15,
    coverageDays: Math.round(clampNum(cfg.coverageDays, 2, 14, 6)),
    cpaleMinFree: Math.round(clampNum(cfg.cpaleMinFree, 0, 600, 180)),
    cpaleFloor: clampNum(cfg.cpaleFloor, 0, 16, 1),
    cpaleMinWeekly: clampNum(cfg.cpaleMinWeekly, 0, 112, 5),
    // 0.45.0: reviews are question sets, so they default to 30 minutes. A length you typed yourself is kept.
    reviewMinutes: Math.round(clampNum(cfg.reviewMinutesSet === true ? cfg.reviewMinutes : DEFAULT_PLAN.reviewMinutes, 0, 120, 30)),
    reviewMinutesSet: cfg.reviewMinutesSet === true,
    gotIt: clampNum(cfg.gotIt, 50, 100, 90),
    closeLine: Math.min(clampNum(cfg.gotIt, 50, 100, 90) - 1, clampNum(cfg.closeLine, 30, 99, 85)),
    recallMinQ: Math.round(clampNum(cfg.recallMinQ, 5, 100, 10)),
    recallTune: cfg.recallTune !== false,
    topicMinutes: Math.round(clampNum(cfg.topicMinutes, 10, 120, 30)),
    integBudget: clampNum(cfg.integBudget, 0, 16, 0),
    integOverrides: cfg.integOverrides && typeof cfg.integOverrides === 'object' ? cfg.integOverrides : {},
    cpaleManual: weekHours(cfg.cpaleManual), integManual: weekHours(cfg.integManual)
  };
}
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const weekdayOf = iso => new Date(iso + 'T00:00:00Z').getUTCDay();
export const mondayOf = iso => addDays(iso, -((weekdayOf(iso) + 6) % 7));
export const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY);
// The INTEG window ends at the later of the term end and the last INTEG assessment, unless the user types a date.
export function resolveIntegEnd({ cfg = {}, term = {}, assessments = [] } = {}) {
  if (isDay(cfg && cfg.integEnd)) return cfg.integEnd;
  const last = (assessments || []).filter(a => a && isDay(a.date)).map(a => a.date).sort().pop() || '';
  const end = term && isDay(term.end) ? term.end : '';
  return [end, last].filter(Boolean).sort().pop() || '';
}
// Classes are fixed busy time: the plan may use only the hours left after them.
export function classHoursOn(date, classes = [], term = null) {
  if (!classes || !classes.length) return 0;
  if (term && ((term.start && date < term.start) || (term.end && date > term.end))) return 0;
  const day = weekdayOf(date);
  return classes.filter(c => Number(c.day) === day).reduce((a, c) => a + hoursOf(c), 0);
}
const availableMinOn = (cfg, date) => Math.max(0, Math.round((cfg.sundaysOff && weekdayOf(date) === 0 ? 0 : cfg.hours[weekdayOf(date)]) * 60));
export const freeHours = (value, date, classes = [], term = null) => { const cfg = normPlanCfg(value); return Math.max(0, availableMinOn(cfg, date) - Math.round(classHoursOn(date, classes, term) * 60)) / 60; };
// Kept for older callers. The planner no longer has a fixed INTEG request: INTEG gets the free hours
// above the CPALE slice during its window, and nothing after it.
export const integBudgetFor = (cfg, date) => allocateDay({ cfg, date }).integTargetMin / 60;
export const cpaleFreeHours = (cfg, date, classes = [], term = null) => allocateDay({ cfg, date, classes, term }).cpaleTargetMin / 60;

// One allocation rule for every planner and every calendar. All values are minutes.
// Inside the INTEG window: CPALE gets its daily slice, INTEG gets the rest.
// Outside the window: CPALE gets everything. Saved plans do not reserve or lock hours.
export function allocateDay({ cfg: value, date, classes = [], term = null }) {
  const cfg = normPlanCfg(value), dow = weekdayOf(date);
  const availableMin = availableMinOn(cfg, date);
  const classMin = Math.max(0, Math.round(classHoursOn(date, classes, term) * 60));
  const freeMin = Math.max(0, availableMin - classMin);
  const integEnd = resolveIntegEnd({ cfg });
  // No end date means INTEG stays first, so an empty field never switches the tracks.
  const phase = !integEnd || date <= integEnd ? 'integ' : 'cpale';
  const cpaleFloorMin = Math.min(freeMin, Math.max(0, Math.round(cfg.cpaleFloor * 60)));
  const cpaleTargetMin = phase === 'integ' ? cpaleFloorMin : freeMin;
  const integTargetMin = Math.max(0, freeMin - cpaleTargetMin);
  return {
    date, dow, phase, integEnd,
    availableMin, classMin, freeMin,
    cpaleFloorMin, cpaleTargetMin, integTargetMin,
    // Legacy names kept so older views read sensible values.
    integRequestedMin: integTargetMin, integRoomMin: integTargetMin, cpaleReservedMin: cpaleFloorMin,
    cpalePlannedMin: 0, integPlannedMin: 0, cpaleManualMin: 0,
    unallocatedMin: Math.max(0, freeMin - cpaleTargetMin - integTargetMin),
    weeklyShortfallMin: 0, cpaleShortfallMin: 0, overBudget: false, shortfallMin: 0
  };
}
// The CPALE weekly minimum is a warning only. It never cuts INTEG.
export function allocateDays({ cfg: value, dates, classes = [], term = null }) {
  const cfg = normPlanCfg(value), days = dates.map(date => ({ date, ...allocateDay({ cfg, date, classes, term }) }));
  const weeks = new Map();
  for (const d of days) { const key = mondayOf(d.date); (weeks.get(key) || weeks.set(key, []).get(key)).push(d); }
  for (const group of weeks.values()) {
    const target = cfg.cpaleMinWeekly * 60 * group.length / 7;
    const short = Math.max(0, Math.round(target - group.reduce((a, d) => a + d.cpaleTargetMin, 0)));
    group[group.length - 1].weeklyShortfallMin = short;
    group[group.length - 1].weeklyTargetMin = Math.round(target);
  }
  return days;
}
// Weight of a subtopic = (Strong cut-off - score) x counted notes files x exam weight (E17: the sheet's
// TOS weight, or 1 where a sheet has none). Unknown score is treated as the Weak cut-off.
export const topicWeight = (t, cS) => Math.max(0, cS.strongFrom - (t.S ?? cS.weakBelow)) * t.size * tosFactor(t);
// Split `units` whole 15-minute units across weights (largest-remainder rounding).
export function split(units, weights) {
  const sum = weights.reduce((a, b) => a + b, 0), raw = weights.map(w => units * w / sum), base = raw.map(Math.floor);
  let rem = units - base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - base[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; k < rem; k++) base[order[k][1]]++;
  return base;
}
// subjects: [{id, topics:[{gid,name,size,ticked,S}]}]; due: [{id,subject,name,priority}] retests already ranked.
export function generatePlan({ start, horizon = 7, cfg, subjects, due = [], cS, classes = [], term = null, minutesByDate = null }) {
  const dates = Array.from({ length: horizon }, (_, i) => addDays(start, i));
  const allocations = allocateDays({ cfg, dates, classes, term });
  const days = [];
  for (let i = 0; i < horizon; i++) {
    const date = dates[i], alloc = allocations[i], free = (minutesByDate ? Math.max(0, Number(minutesByDate[date]) || 0) : alloc.cpaleTargetMin) / 60;
    if (free > 0) days.push({ date, hours: free, classMin: alloc.classMin, alloc });
  }
  const subs = subjects.map(s => ({ ...s, ws: s.topics.map(t => ({ t, w: topicWeight(t, cS) })).filter(x => x.w > 0) })).filter(s => s.ws.length);
  const need = subs.map(s => s.ws.reduce((a, x) => a + x.w, 0)), total = need.reduce((a, b) => a + b, 0);
  const planned = Object.fromEntries(subs.map(s => [s.id, 0])), topicHours = {}, usedDue = new Set();
  let cur = null, left = 0, soFar = 0;
  const out = [];
  for (const day of days) {
    let subject = null;
    if (subs.length) {
      if (left > 0 && cur) subject = cur;
      else {
        let best = -Infinity;
        subs.forEach((s, i) => { const def = need[i] / total * (soFar + day.hours) - planned[s.id]; if (def > best + 1e-9) { best = def; subject = s.id; } });
        cur = subject; left = cfg.blockDays;
      }
      left--;
    }
    const units = Math.floor(day.hours * 60 / 15), avail = due.filter(x => !usedDue.has(x.id));
    const rSlots = Math.min(Math.floor(cfg.reviewMinutes / 15), Math.floor(units / 3), avail.length), reviews = [];
    for (const x of avail.slice(0, rSlots)) { usedDue.add(x.id); reviews.push({ ...x, minutes: 15 }); }
    const items = [];
    if (subject) {
      const s = subs.find(x => x.id === subject), studyUnits = units - reviews.length;
      const cand = s.ws.map(x => ({ ...x, p: x.w / (1 + (topicHours[x.t.gid] || 0)) })).sort((a, b) => b.p - a.p || a.t.name.localeCompare(b.t.name)).slice(0, Math.max(1, Math.min(cfg.focus, studyUnits)));
      const u = split(studyUnits, cand.map(c => c.p));
      cand.forEach((c, i) => {
        if (u[i] > 0) { items.push({ subject, gid: c.t.gid, name: c.t.name, minutes: u[i] * 15, kind: 'study', label: c.t.ticked < c.t.size ? 'Make or review notes' : 'Practice questions and test' }); topicHours[c.t.gid] = (topicHours[c.t.gid] || 0) + u[i] * 15 / 60; }
      });
      planned[subject] += day.hours;
    }
    soFar += day.hours;
    out.push({ ...day, subject, items, reviews });
  }
  return { days: out, shares: subs.map((s, i) => ({ subject: s.id, share: need[i] / total })) };
}
export function planItems(days, now) {
  const out = [];
  for (const day of days) {
    for (const it of day.items) out.push({ id: `p:${day.date}:${it.subject}:${it.gid}`, date: day.date, subject: it.subject, gid: it.gid, name: it.name, minutes: it.minutes, kind: 'study', label: it.label, done: false, createdAt: now });
    for (const r of day.reviews) out.push({ id: `p:${day.date}:rv:${r.id}`, date: day.date, subject: r.subject, gid: '', name: r.name, minutes: r.minutes, kind: 'review', label: 'Spaced review', done: false, createdAt: now });
  }
  return out;
}
// Saving a plan replaces future unfinished items only; past and finished items are never touched.
export function mergePlan(existing, generated, today) {
  const stale = p => p.date >= today && !p.done, keep = new Set(existing.filter(p => !stale(p)).map(p => p.id));
  return { remove: existing.filter(stale), add: generated.filter(p => !keep.has(p.id)) };
}
export const missedItems = (plan, today) => plan.filter(p => p.date < today && !p.done);
// A ticked INTEG plan item is real study. Its topics keep the minutes and the plan date in the Tracker,
// once per plan item. Phases stay the user's own claim, so mastery does not change here.
const tickShare = item => Math.round((Number(item && item.minutes) || 0) / Math.max(1, ((item && item.topics) || []).length));
const tickList = rec => (Array.isArray(rec && rec.planTicks) ? rec.planTicks : []).map(String);
export function planTick(rec, item) {
  const r = { ...(rec || {}) }, id = String((item && item.id) || ''), ticks = tickList(r);
  if (!id || ticks.includes(id)) return r;
  return { ...r, planMin: Math.max(0, Math.round(Number(r.planMin) || 0) + tickShare(item)), planTicks: [...ticks, id], lastPlanDate: String((item && item.date) || r.lastPlanDate || '') };
}
export function planUntick(rec, item) {
  const r = { ...(rec || {}) }, id = String((item && item.id) || ''), ticks = tickList(r);
  if (!id || !ticks.includes(id)) return r;
  return { ...r, planMin: Math.max(0, Math.round(Number(r.planMin) || 0) - tickShare(item)), planTicks: ticks.filter(x => x !== id) };
}
export function weekSummary({ today, cfg, sessions, plan, classes = [], term = null, horizon = 7 }) {
  const mon = mondayOf(today), dates = Array.from({ length: horizon }, (_, i) => addDays(mon, i));
  const allocations = allocateDays({ cfg, dates, classes, term });
  const rows = [];
  for (let i = 0; i < horizon; i++) {
    const date = dates[i], alloc = allocations[i], cls = alloc.classMin, avail = alloc.freeMin;
    const actual = sessions.filter(s => !s.removedAt && s.date === date).reduce((a, s) => a + s.minutes, 0);
    const items = plan.filter(p => p.date === date), planned = items.reduce((a, p) => a + p.minutes, 0), doneMin = items.filter(p => p.done).reduce((a, p) => a + p.minutes, 0);
    const status = date > today ? 'upcoming' : planned === 0 ? (actual > 0 ? 'unplanned' : 'none') : doneMin >= planned ? 'done' : date === today ? 'today' : 'missed';
    rows.push({ date, avail, cpaleTarget: alloc.cpaleTargetMin, integTarget: alloc.integTargetMin, weeklyShortfallMin: alloc.weeklyShortfallMin || 0, classMin: cls, planned, actual, doneMin, items: items.length, status });
  }
  const sum = k => rows.reduce((a, r) => a + r[k], 0);
  return { monday: mon, rows, free: sum('avail'), target: sum('cpaleTarget'), integTarget: sum('integTarget'), weeklyShortfallMin: sum('weeklyShortfallMin'), classes: sum('classMin'), actual: sum('actual'), planned: sum('planned') };
}
