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
