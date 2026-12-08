// Sprint 2 pure logic (no DOM, no IndexedDB) so it can be tested in Node.
// E8 four study blocks, E7 the 1-10 self-rating, E17 the workbook's TOS weights.
export const DEFAULT_BLOCKS = [
  { id: 'b-completion', name: 'Completion', from: '', to: '' },
  { id: 'b-mastery', name: 'Mastery', from: '', to: '' },
  { id: 'b-preweek', name: 'Pre-week', from: '', to: '' },
  { id: 'b-final', name: 'Final week', from: '', to: '' }];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
// A real calendar date: the pattern alone would accept 2026-13-01.
export const isDate = s => {
  if (typeof s !== 'string' || !ISO.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
// Always the four blocks in order, keeping whatever dates have been saved (edits never drop a block).
export function normBlocks(list) {
  const saved = Array.isArray(list) ? list.filter(b => b && b.id) : [];
  return DEFAULT_BLOCKS.map(d => ({ ...d, ...(saved.find(b => b.id === d.id) || {}) }));
}
export function validateBlocks(list) {
  for (const b of normBlocks(list)) {
    if ((b.from && !isDate(b.from)) || (b.to && !isDate(b.to))) return { ok: false, msg: `"${b.name}": enter a valid date.` };
    if (b.from && b.to && b.to < b.from) return { ok: false, msg: `"${b.name}": the end date is before the start date.` };
  }
  return { ok: true };
}
export const daysTo = (date, today) => (!isDate(date) || !isDate(today))
  ? null : Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 864e5);
// The block today falls in; otherwise the next one to start; otherwise the last one that ran.
// Blocks with no dates at all are ignored, so an untouched app behaves exactly as before.
export function activeBlock(list, today) {
  const B = normBlocks(list).filter(b => b.from || b.to);
  if (!B.length) return null;
  const inside = B.find(b => (!b.from || today >= b.from) && (!b.to || today <= b.to));
  if (inside) return { ...inside, state: 'current' };
  const next = B.filter(b => b.from && b.from > today).sort((a, b) => a.from.localeCompare(b.from))[0];
  if (next) return { ...next, state: 'upcoming' };
  const last = [...B].sort((a, b) => (b.to || b.from).localeCompare(a.to || a.from))[0];
  return { ...last, state: 'past' };
}

// ---- E7: the 1-10 self-rating ----
// It is confidence ("would I get a question right?"), never a score. It breaks ties between equally
// scored subtopics and shows where confidence and measured results disagree.
export const SELF_MIN = 1, SELF_MAX = 10, GAP = 20;
export const selfOk = v => Number.isInteger(v) && v >= SELF_MIN && v <= SELF_MAX;
export const selfPct = v => (selfOk(Number(v)) ? Number(v) * 10 : null);
export const confidenceGap = (self, score) => {
  const p = selfPct(self);
  return p == null || score == null || !Number.isFinite(score) ? null : p - score;
};
export const gapLabel = g => (g == null ? '' : g >= GAP ? 'Overconfident' : g <= -GAP ? 'Underconfident' : '');
// Equal scores: the subtopic you feel worse about goes first. Unrated sorts last.
export const byScoreThenSelf = (a, b) => (a.S - b.S) || ((a.self ?? SELF_MAX + 1) - (b.self ?? SELF_MAX + 1));

// ---- E17: TOS weights ----
// A sheet with no weight for an item counts as 1, so nothing changes where weights are absent.
export const tosFactor = n => { const t = Number(n && n.tos); return t > 0 ? t : 1; };
export const tosLabel = n => (Number(n && n.tos) > 0 ? `TOS ${n.tos}` : '');
