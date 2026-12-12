// Pure syllabus-editing helpers (no DOM, no IndexedDB) so they can be tested in Node.
// A node's label is an optional code plus a title. Codes use a chart-of-accounts block scheme:
// a chapter is n000 (1000, 2000 ...), its first subtopic n100 (1100), and a subtopic's own child
// n101 (1101). The code is derived from the parent, so it can never drift away from its chapter.
// Nothing here changes an id, so ticks, notes links, ratings and comments stay attached.
const CODE_RE = /^([0-9]+(?:\.[0-9]+)*[a-z]?)\s+(.+)$/;
// Digits (3 to 5 for a block, more segments dotted), an optional 2-digit tail, an optional letter,
// and an optional subject prefix such as FAR-101 for rows numbered like the notes files.
const VALID_CODE = /^(?:[A-Za-z]{2,6}-)?[0-9]{1,5}(?:\.[0-9]{1,2})*[a-z]?$/;
export function splitCode(name = '') {
  const s = String(name).trim(), m = s.match(CODE_RE);
  return m ? { code: m[1], title: m[2].trim() } : { code: '', title: s };
}
export const nodeCode = n => (n && n.code ? String(n.code) : splitCode(n && n.name).code);
export const nodeTitle = n => (n && n.code ? String(n.name || '') : splitCode(n && n.name).title);
const lastNum = c => { const m = String(c).match(/(\d+)(?!.*\d)/); return m ? Number(m[1]) : 0; };
export const pad4 = n => String(n).padStart(4, '0');
// A chapter block: the first chapter is 1000, the second 2000, and so on.
export const chapterCode = index => pad4((index + 1) * 1000);
// One level below a block. Chapters use hundreds (1100, 1200) unless they hold more than nine
// children, in which case they run 1001, 1002 ... Subtopics use the next free number (1101), and a
// subtopic's own children hang off a dot (1101.01) so a leaf can always hold another level.
export function childCode(parent, index, total = 0) {
  const base = String(parent || ''), b = Number(base);
  if (!base || !Number.isFinite(b)) return '';
  if (b % 1000 === 0) return total > 9 ? pad4(b + index) : pad4(b + 100 * index);
  if (b % 100 === 0) return pad4(b + index);
  return `${base}.${String(index).padStart(2, '0')}`;
}
// Next free code at one level, following the block rules above.
export function nextChildCode(parent = {}, children = []) {
  const base = nodeCode(parent), codes = children.map(c => nodeCode(c)).filter(Boolean), used = new Set(codes), b = Number(base);
  if (!base) { // a topic holds chapters: 1000, 2000 ...
    const top = Math.max(0, ...codes.map(c => Number(String(c).replace(/[^0-9]/g, '')) || 0));
    return pad4((Math.floor(top / 1000) + 1) * 1000);
  }
  // Legacy dotted codes (single digit or already dotted) keep the old 1 -> 1.1 behaviour so existing
  // rows and the model tests keep working; only 4-digit block codes get the chart-of-accounts rule.
  if (!Number.isFinite(b) || b < 1000) {
    const n = children.reduce((a, c) => Math.max(a, lastNum(nodeCode(c))), 0) + 1;
    return `${base}.${n}`;
  }
  if (!Number.isFinite(b)) return `${base}.1`;
  if (b % 1000 === 0) {
    if (codes.length >= 9) { for (let i = 1; i <= 99; i++) if (!used.has(pad4(b + i))) return pad4(b + i); return pad4(b + codes.length + 1); }
    for (let i = 1; i <= 9; i++) if (!used.has(pad4(b + 100 * i))) return pad4(b + 100 * i);
    return pad4(b + 1000);
  }
  if (b % 100 === 0) {
    for (let i = 1; i <= 99; i++) if (!used.has(pad4(b + i))) return pad4(b + i);
    return `${base}.01`;
  }
  for (let i = 1; i <= 99; i++) { const c = `${base}.${String(i).padStart(2, '0')}`; if (!used.has(c)) return c; }
  return `${base}.99`;
}
// Next free top-level code (kept for callers that only have a flat list).
export const nextCode = (siblings = []) => String(siblings.reduce((a, s) => Math.max(a, lastNum(nodeCode(s))), 0) + 1);
// Swap one sibling with its neighbour and renumber that level 0..n-1. Returns the nodes to persist.
export function movedOrders(siblings = [], index, dir) {
  const arr = [...siblings].sort((a, b) => a.order - b.order);
  const j = index + dir;
  if (index < 0 || index >= arr.length || j < 0 || j >= arr.length) return [];
  [arr[index], arr[j]] = [arr[j], arr[index]];
  return arr.map((n, i) => ({ ...n, order: i }));
}
// A code is a short label: a block (4100), a block with a dot tail (4101.01), or a materials-style
// number such as FAR-101. Titles are required; codes are optional.
export function validateNode({ code = '', title = '' } = {}) {
  const c = String(code).trim(), t = String(title).trim();
  if (!t) return { ok: false, msg: 'Enter a title.' };
  if (c && !VALID_CODE.test(c)) return { ok: false, msg: 'A code is a number such as 4100 or 4101.01 (letters and one dash are allowed, like FAR-101).' };
  return { ok: true, code: c, title: t };
}
