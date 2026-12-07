// Pure syllabus-editing helpers (no DOM, no IndexedDB) so they can be tested in Node.
// A node's label is an optional code ("1", "1.2", "00x") plus a title. Existing rows keep the code
// inside their name, so the split is done on display; a code is only stored once the owner edits it.
// Nothing here changes an id, so ticks, notes links and comments stay attached to the same item.
const CODE_RE = /^([0-9]+(?:\.[0-9]+)*[a-z]?)\s+(.+)$/;
export function splitCode(name = '') {
  const s = String(name).trim(), m = s.match(CODE_RE);
  return m ? { code: m[1], title: m[2].trim() } : { code: '', title: s };
}
export const nodeCode = n => (n && n.code ? String(n.code) : splitCode(n && n.name).code);
export const nodeTitle = n => (n && n.code ? String(n.name || '') : splitCode(n && n.name).title);
const lastNum = c => { const m = String(c).match(/(\d+)(?!.*\d)/); return m ? Number(m[1]) : 0; };
// Next free code at one level: highest last number found among the siblings, plus one.
export const nextCode = (siblings = []) => String(siblings.reduce((a, s) => Math.max(a, lastNum(nodeCode(s))), 0) + 1);
// Child codes hang off the parent's code: 1 -> 1.1, 1.4 -> 1.5, no parent code -> 1, 2, ...
export function nextChildCode(parent = {}, children = []) {
  const base = nodeCode(parent), n = children.reduce((a, c) => Math.max(a, lastNum(nodeCode(c))), 0) + 1;
  return base ? `${base}.${n}` : String(n);
}
// Swap one sibling with its neighbour and renumber that level 0..n-1. Returns the nodes to persist.
export function movedOrders(siblings = [], index, dir) {
  const arr = [...siblings].sort((a, b) => a.order - b.order);
  const j = index + dir;
  if (index < 0 || index >= arr.length || j < 0 || j >= arr.length) return [];
  [arr[index], arr[j]] = [arr[j], arr[index]];
  return arr.map((n, i) => ({ ...n, order: i }));
}
// A code is a short label: digits with dots and at most one trailing letter (1, 1.2, 00x).
export function validateNode({ code = '', title = '' } = {}) {
  const c = String(code).trim(), t = String(title).trim();
  if (!t) return { ok: false, msg: 'Enter a title.' };
  if (c && !/^[0-9]+(\.[0-9]+)*[a-z]?$/i.test(c)) return { ok: false, msg: 'A code can be numbers, dots and one trailing letter, like 1, 1.2 or 00x.' };
  return { ok: true, code: c, title: t };
}
