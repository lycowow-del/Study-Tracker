// Marks on a page: highlight, underline, note, pen, rectangle, ellipse.
// Positions are kept between 0 and 1 of the page box, so a mark lands on the same words
// at any screen size, zoom or rotation.

export const COLORS = [
  { id: 'yellow', hex: '#ffe27a' },
  { id: 'green', hex: '#b9f0a8' },
  { id: 'pink', hex: '#ffc2d6' },
  { id: 'blue', hex: '#b9dcff' }
];

export const colorHex = id => (COLORS.find(c => c.id === id) || COLORS[0]).hex;

export const TOOLS = [
  ['select', 'Select'], ['highlight', 'Highlight'], ['underline', 'Underline'],
  ['note', 'Note'], ['pen', 'Pen'], ['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['eraser', 'Erase']
];

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const round = v => Math.round(v * 10000) / 10000;

// A pixel rectangle inside the page box becomes a stored rectangle.
export function normRect(rect, box) {
  const w = box && box.w, h = box && box.h;
  if (!w || !h) return null;
  const x = clamp(rect.x / w), y = clamp(rect.y / h);
  const rw = clamp((rect.w || 0) / w, 0, 1 - x), rh = clamp((rect.h || 0) / h, 0, 1 - y);
  return [round(x), round(y), round(rw), round(rh)];
}

// The same rectangle back in pixels for drawing.
export const pxRect = (r, box) => ({ x: r[0] * box.w, y: r[1] * box.h, w: r[2] * box.w, h: r[3] * box.h });

export const normPoint = (p, box) => (box && box.w && box.h ? [round(clamp(p.x / box.w)), round(clamp(p.y / box.h))] : null);
export const pxPoint = (p, box) => ({ x: p[0] * box.w, y: p[1] * box.h });

// A freehand path with the near-duplicate points dropped, so a stroke stays small.
export function simplifyPath(points, minGap = 1.5) {
  const out = [];
  for (const p of points || []) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(p.x - last.x) < minGap && Math.abs(p.y - last.y) < minGap) continue;
    out.push({ x: p.x, y: p.y });
  }
  return out;
}

// The rectangle that holds two corners: used by the rectangle and ellipse tools.
export function cornerBox(a, b) {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

export const newId = () => 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

export function addMark(list, mark) {
  return [...(Array.isArray(list) ? list : []), mark];
}

export function dropMark(list, id) {
  return (Array.isArray(list) ? list : []).filter(m => m && m.id !== id);
}

export const marksOfPage = (list, page) => (Array.isArray(list) ? list : []).filter(m => m && m.page === page);
export const pageMarkCount = (list, page) => marksOfPage(list, page).length;

// Merge rectangles that sit on the same line, so a highlight is one bar per line.
export function mergeRects(rects, lineTol = 3) {
  const sorted = [...(rects || [])].filter(r => r && r.w > 0 && r.h > 0).sort((a, b) => (a.y - b.y) || (a.x - b.x));
  const out = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.y - r.y) <= lineTol && r.x <= last.x + last.w + 6) {
      const right = Math.max(last.x + last.w, r.x + r.w);
      const bottom = Math.max(last.y + last.h, last.y + last.h);
      last.w = right - last.x;
      last.h = bottom - last.y;
    } else out.push({ x: r.x, y: r.y, w: r.w, h: r.h });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 0.44.4 — helpers for the continuous-scroll viewer (js/pdf-pane.js).
// All of these work in "page units" (PDF points at scale 1) unless the name says norm.
// ---------------------------------------------------------------------------

// Ink colours are stronger than the highlight colours, so a pen line reads on white paper.
// The four old ids stay valid: marks saved before 0.44.4 keep their colour family.
export const INK = [
  { id: 'black', hex: '#1f2933' }, { id: 'red', hex: '#d93025' }, { id: 'blue', hex: '#1a73e8' },
  { id: 'green', hex: '#188038' }, { id: 'yellow', hex: '#e6a700' }
];
const INK_LEGACY = { pink: '#d6336c' };
export const inkHex = id => (INK.find(c => c.id === id) || {}).hex || INK_LEGACY[id] || INK[1].hex;
export const PEN_WIDTHS = [1.5, 2.6, 5];
export const PIN = 20; // sticky-note pin size in page units

// Ramer–Douglas–Peucker: keeps the shape of a stroke with far fewer points.
export function rdp(points, eps = 0.35) {
  const pts = points || [];
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i], pts[a], pts[b]);
      if (d > max) { max = d; idx = i; }
    }
    if (idx > -1 && max > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Distance from point p to the segment a-b.
export function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// An SVG path through the points, rounded with quadratic curves through the midpoints.
// The live preview and the saved mark use this same function, so nothing "jumps" on release.
export function smoothPath(pts) {
  const n = (pts || []).length;
  if (!n) return '';
  const f = v => Math.round(v * 100) / 100;
  if (n === 1) return `M${f(pts[0].x)} ${f(pts[0].y)}l0.01 0`;
  if (n === 2) return `M${f(pts[0].x)} ${f(pts[0].y)}L${f(pts[1].x)} ${f(pts[1].y)}`;
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 1; i < n - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
    d += `Q${f(pts[i].x)} ${f(pts[i].y)} ${f(mx)} ${f(my)}`;
  }
  return d + `L${f(pts[n - 1].x)} ${f(pts[n - 1].y)}`;
}

// Selection rectangles (already in normalised page space) become one tidy bar per line.
// Pieces on the same line are joined, and a bar never reaches into the line below it.
export function mergeLineRects(rects, gap = 0.004) {
  const rs = (rects || []).filter(r => r && r.w > 0 && r.h > 0).map(r => ({ ...r })).sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2) || a.x - b.x);
  const lines = [];
  for (const r of rs) {
    const cy = r.y + r.h / 2;
    const ln = lines.find(l => Math.abs((l.y + l.h / 2) - cy) < Math.min(l.h, r.h) * 0.5 && r.x <= l.x + l.w + gap && r.x + r.w >= l.x - gap);
    if (ln) { const x2 = Math.max(ln.x + ln.w, r.x + r.w), y2 = Math.max(ln.y + ln.h, r.y + r.h); ln.x = Math.min(ln.x, r.x); ln.y = Math.min(ln.y, r.y); ln.w = x2 - ln.x; ln.h = y2 - ln.y; }
    else lines.push(r);
  }
  lines.sort((a, b) => a.y - b.y || a.x - b.x);
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const a = lines[i], b = lines[j];
    if (b.y > a.y + a.h) break;
    const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    if (overlapX > 0 && b.y > a.y && a.y + a.h > b.y) a.h = b.y - a.y;
  }
  return lines.filter(l => l.h > 0);
}

// The box that holds a mark, in page units. Used for the selection outline and the small bar above it.
export function markBox(m, W, H) {
  if (!m) return null;
  if (m.type === 'pen') {
    const ps = (m.path || []).map(p => ({ x: p[0] * W, y: p[1] * H }));
    if (!ps.length) return null;
    const pad = (m.w || 2.6) / 2;
    const x1 = Math.min(...ps.map(p => p.x)) - pad, x2 = Math.max(...ps.map(p => p.x)) + pad;
    const y1 = Math.min(...ps.map(p => p.y)) - pad, y2 = Math.max(...ps.map(p => p.y)) + pad;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  const rs = (m.rects || []).map(r => pxRect(r, { w: W, h: H }));
  if (!rs.length) return null;
  if (m.type === 'note') return { x: rs[0].x, y: rs[0].y, w: PIN, h: PIN };
  const x1 = Math.min(...rs.map(r => r.x)), y1 = Math.min(...rs.map(r => r.y));
  const x2 = Math.max(...rs.map(r => r.x + r.w)), y2 = Math.max(...rs.map(r => r.y + r.h));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

// Does the point hit this mark? tol is the reach in page units (about 6 screen pixels).
// Shapes are hit on their outline only, so pressing inside a box still selects the text under it.
export function hitMark(m, pt, W, H, tol = 4) {
  if (!m || !pt) return false;
  const box = { w: W, h: H };
  if (m.type === 'highlight' || m.type === 'underline') {
    return (m.rects || []).some(r => { const p = pxRect(r, box); return pt.x >= p.x - tol && pt.x <= p.x + p.w + tol && pt.y >= p.y - tol && pt.y <= p.y + p.h + tol; });
  }
  if (m.type === 'note') {
    const r = (m.rects || [])[0]; if (!r) return false; const p = pxRect(r, box);
    return pt.x >= p.x - tol && pt.x <= p.x + PIN + tol && pt.y >= p.y - tol && pt.y <= p.y + PIN + tol;
  }
  if (m.type === 'pen') {
    const ps = (m.path || []).map(p => ({ x: p[0] * W, y: p[1] * H }));
    const reach = (m.w || 2.6) / 2 + tol;
    if (ps.length === 1) return Math.hypot(pt.x - ps[0].x, pt.y - ps[0].y) <= reach;
    for (let i = 1; i < ps.length; i++) if (segDist(pt, ps[i - 1], ps[i]) <= reach) return true;
    return false;
  }
  if (m.type === 'rect' || m.type === 'ellipse') {
    const r = (m.rects || [])[0]; if (!r) return false; const p = pxRect(r, box);
    const reach = (m.w || 2) / 2 + tol;
    if (m.type === 'rect') {
      const inOuter = pt.x >= p.x - reach && pt.x <= p.x + p.w + reach && pt.y >= p.y - reach && pt.y <= p.y + p.h + reach;
      const inInner = pt.x > p.x + reach && pt.x < p.x + p.w - reach && pt.y > p.y + reach && pt.y < p.y + p.h - reach;
      return inOuter && !inInner;
    }
    const rx = Math.max(1, p.w / 2), ry = Math.max(1, p.h / 2);
    const d = Math.hypot((pt.x - (p.x + rx)) / rx, (pt.y - (p.y + ry)) / ry);
    return Math.abs(d - 1) * Math.min(rx, ry) <= reach;
  }
  return false;
}

// The top-most mark of a page under the point (marks later in the list sit on top).
export function topHit(list, page, pt, W, H, tol) {
  const mine = marksOfPage(list, page);
  for (let i = mine.length - 1; i >= 0; i--) if (hitMark(mine[i], pt, W, H, tol)) return mine[i];
  return null;
}
