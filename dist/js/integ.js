// Pure Integ logic (no DOM or IndexedDB): grades, what-if targets, classes, coursework stages.
// Release A of Phase 3.5.
export const DEFAULT_CUTOFF = 75;
export const DEFAULT_BASE = 50;
export const STAGES = [['async', 'Async / Pre-read'], ['lecture', 'Prof Lecture'], ['drill', 'Reviewer Drill']];
// Traffic-light tags map onto the same 1-10 self-rating that Screening and Analytics use.
export const CONF = { Weak: 3, Fair: 6, Mastered: 9 };
export const CONF_NAMES = ['Weak', 'Fair', 'Mastered'];
export const confOf = n => (n == null || n === '' ? '' : n <= 4 ? 'Weak' : n <= 7 ? 'Fair' : 'Mastered');
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function defaultComponents() {
  return [
    { id: 'quizzes', name: 'Quizzes', weight: 20, score: null },
    { id: 'departmentals', name: 'Departmentals', weight: 40, score: null },
    { id: 'mock', name: 'Mock Boards', weight: 40, score: null }
  ];
}
export function defaultCfg() {
  return { cutoff: DEFAULT_CUTOFF, mode: 'raw', base: DEFAULT_BASE, components: defaultComponents() };
}
const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const clampScore = v => { const n = num(v); return n == null ? null : Math.min(100, Math.max(0, n)); };

// A saved record may be older or partly edited; fill the holes and drop empty components.
export function normCfg(r) {
  const d = defaultCfg();
  if (!r || typeof r !== 'object') return d;
  const list = Array.isArray(r.components) && r.components.length ? r.components : d.components;
  return {
    cutoff: Number.isFinite(Number(r.cutoff)) ? Math.min(100, Math.max(0, Number(r.cutoff))) : d.cutoff,
    mode: r.mode === 'transmute' ? 'transmute' : 'raw',
    base: Number.isFinite(Number(r.base)) ? Math.min(99, Math.max(0, Number(r.base))) : d.base,
    components: list.map((c, i) => ({
      id: String(c.id || 'c' + i), name: String(c.name || 'Component ' + (i + 1)),
      weight: Math.max(0, Number(c.weight) || 0), score: clampScore(c.score),
      // Optional: fill a blank score from the logged Integ results of this assessment type.
      srcTypeId: String(c.srcTypeId || '')
    }))
  };
}

export function totals(cfg) {
  const c = normCfg(cfg).components;
  const weight = c.reduce((a, x) => a + x.weight, 0);
  const done = c.filter(x => x.score != null);
  const doneWeight = done.reduce((a, x) => a + x.weight, 0);
  const points = done.reduce((a, x) => a + x.weight * x.score, 0);
  return { weight, doneWeight, remainingWeight: Math.max(0, weight - doneWeight), points };
}

// Current grade uses the work that has a score, so an empty component does not pull it down.
export function currentRaw(cfg) {
  const t = totals(cfg);
  return t.doneWeight > 0 ? t.points / t.doneWeight : null;
}
export function transmute(raw, cfg) {
  const c = normCfg(cfg);
  if (raw == null) return null;
  if (c.mode !== 'transmute') return raw;
  return c.base + raw * (100 - c.base) / 100;
}
export function grade(cfg) {
  const c = normCfg(cfg), t = totals(c), raw = currentRaw(c), final = transmute(raw, c);
  return { raw, final, cutoff: c.cutoff, passed: final != null && final >= c.cutoff, ...t };
}
// What average is needed on the components that still have no score?
// Transmutation is inverted first, so the answer is in raw percentage points.
export function whatIf(cfg) {
  const c = normCfg(cfg), t = totals(c), raw = currentRaw(c);
  const now = transmute(raw, c);
  if (!t.remainingWeight) {
    const status = now == null ? 'none' : now >= c.cutoff ? 'secure' : 'none';
    return { status, needed: now == null ? null : 0, now, remainingWeight: 0, message: now == null ? 'Add a score to see the grade.' : 'No components left. This grade is final.' };
  }
  // The floor: the remaining components score 0. If that still passes, the cut-off is safe.
  const floor = transmute(t.points / t.weight, c);
  if (floor != null && floor >= c.cutoff) {
    return { status: 'secure', needed: 0, now, remainingWeight: t.remainingWeight, message: 'Cut-off reached already. Keep the remaining work above zero.' };
  }
  const targetRaw = c.mode === 'transmute' && c.base < 100 ? (c.cutoff - c.base) * 100 / (100 - c.base) : c.cutoff;
  const needed = (targetRaw * t.weight - t.points) / t.remainingWeight;
  if (needed > 100) return { status: 'impossible', needed, now, remainingWeight: t.remainingWeight, message: 'Not reachable with these weights and this cut-off.' };
  if (needed <= 0) return { status: 'secure', needed: 0, now, remainingWeight: t.remainingWeight, message: 'Cut-off reached already. Keep the remaining work above zero.' };
  return { status: 'ok', needed, now, remainingWeight: t.remainingWeight, message: `Average needed on the remaining ${Math.round(t.remainingWeight)}% of the grade.` };
}

// ---- classes ----
export const minutesOf = hhmm => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h > 23 || mi > 59 ? null : h * 60 + mi;
};
export const hoursOf = c => {
  const a = minutesOf(c.start), b = minutesOf(c.end);
  return a == null || b == null || b <= a ? 0 : (b - a) / 60;
};
export function validClass(c) {
  return !!c && typeof c.subject === 'string' && c.subject.length > 0
    && Number.isInteger(Number(c.day)) && Number(c.day) >= 0 && Number(c.day) <= 6
    && minutesOf(c.start) != null && minutesOf(c.end) != null && minutesOf(c.end) > minutesOf(c.start);
}
export const overlap = (a, b) => Number(a.day) === Number(b.day) && minutesOf(a.start) < minutesOf(b.end) && minutesOf(b.start) < minutesOf(a.end);
export const weeklyHours = (classes, subject) => classes.filter(c => c.subject === subject).reduce((a, c) => a + hoursOf(c), 0);
export const classesByDay = classes => [...classes].sort((a, b) => WEEK_ORDER.indexOf(Number(a.day)) - WEEK_ORDER.indexOf(Number(b.day)) || minutesOf(a.start) - minutesOf(b.start));

// ---- coursework ----
export function coursework(r, id = '') {
  const o = r && typeof r === 'object' ? r : {};
  return { id: o.id || id, subject: o.subject || '', stages: { async: !!(o.stages && o.stages.async), lecture: !!(o.stages && o.stages.lecture), drill: !!(o.stages && o.stages.drill) }, conf: CONF_NAMES.includes(o.conf) ? o.conf : '', link: String(o.link || ''), updatedAt: o.updatedAt || '' };
}
export const stagesDone = r => STAGES.filter(([k]) => !!(r && r.stages && r.stages[k])).length;
