// The week grid: a timetable with your classes, study windows and plan blocks.
// Blocks can be dragged to another time or day, and study blocks can be stretched from their bottom edge.
// The grid draws and reports. It never saves; the planner page does that through onCommit.
import { h } from './ui.js';
import { toMin, toHHMM, addDays, weekdayOf } from './planner.js';
import { classSlots, findConflicts } from './week-engine.js';

export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOUR_PX = 52, SNAP = 15;
export const clock = m => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')}`;
export const clock12 = m => `${clock(m)} ${Math.floor(m / 60) >= 12 ? 'PM' : 'AM'}`;
const hourLabel = m => `${((Math.floor(m / 60) + 11) % 12) + 1} ${Math.floor(m / 60) >= 12 ? 'PM' : 'AM'}`;
const LOCK = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>';
const TICK = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';

const labelOf = e => (e.kind === 'review' ? 'Reviews' : e.kind === 'cpale' ? 'CPALE' : e.subject);
const detailOf = e => {
  const it = e.items[0];
  if (e.kind === 'review') { const n = (it.recalls || []).length; return n ? `${n} topic${n === 1 ? '' : 's'} due` : 'no reviews due'; }
  if (e.kind === 'cpale') return e.items.map(x => x.name).filter(Boolean).join(', ');
  return (it.topics || []).map(t => t.name).join(', ') || (it.note || 'no topics yet');
};

export function weekGrid({ week, cfg, classes = [], term = null, entries = [], selKey = '', today = '', nowMin = null, onSelect = () => {}, onCommit = () => {} }) {
  const all = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const showSun = cfg.windows[0].on || entries.some(e => weekdayOf(e.date) === 0 && all.includes(e.date));
  const cols = showSun ? all : all.slice(0, 6);
  const cls = Object.fromEntries(cols.map(d => [d, classSlots(d, classes, term)]));
  const mine = entries.filter(e => cols.includes(e.date));
  const bad = findConflicts(mine, cls);

  let lo = 1440, hi = 0;
  for (const d of cols) {
    const w = cfg.windows[weekdayOf(d)];
    if (w.on) { lo = Math.min(lo, toMin(w.start)); hi = Math.max(hi, toMin(w.end)); }
    for (const c of cls[d]) { lo = Math.min(lo, c.start); hi = Math.max(hi, c.end); }
  }
  for (const e of mine) if (e.timed) { lo = Math.min(lo, e.start); hi = Math.max(hi, e.end); }
  if (lo >= hi) { lo = 8 * 60; hi = 20 * 60; }
  lo = Math.max(0, Math.floor(lo / 60) * 60); hi = Math.min(1440, Math.ceil(hi / 60) * 60);
  const pm = HOUR_PX / 60, height = (hi - lo) * pm;
  const y = m => (m - lo) * pm;

  const axis = h('div', { class: 'wk-axis', style: `height:${height}px` },
    ...Array.from({ length: (hi - lo) / 60 + 1 }, (_, i) => h('i', { style: `top:${i * HOUR_PX}px` }, i === 0 && lo === 0 ? '' : hourLabel(lo + i * 60))));

  const heads = cols.map(d => {
    const mins = mine.filter(e => e.date === d && e.timed).reduce((a, e) => a + (e.end - e.start), 0);
    const hasBad = mine.some(e => e.date === d && bad.has(e.key));
    return h('div', { class: 'wk-hd' + (d === today ? ' today' : '') },
      h('b', {}, `${DOW[weekdayOf(d)]} ${d.slice(8)}`), h('span', {}, mins ? `${(mins / 60).toFixed(mins % 60 ? 1 : 0)} h planned` : 'nothing planned'),
      hasBad ? h('em', { title: 'Two blocks overlap, or a block sits on a class' }, 'overlap') : null);
  });

  const body = h('div', { class: 'wk-cols' });
  const colEls = new Map();

  const makeBlock = (e, colEl) => {
    const top = y(e.start), ht = Math.max(14, (e.end - e.start) * pm - 2);
    const canResize = e.store === 'ip' && e.kind === 'study' && !e.locked;
    const el = h('div', {
      class: `wk-blk wk-${e.kind}${e.done ? ' done' : ''}${e.locked ? ' locked' : ''}${e.key === selKey ? ' sel' : ''}${bad.has(e.key) ? ' bad' : ''}`,
      style: `top:${top}px;height:${ht}px`, tabindex: '0', role: 'button',
      'aria-label': `${labelOf(e)} ${clock12(e.start)} to ${clock12(e.end)}${e.done ? ', done' : ''}`,
      title: `${labelOf(e)} · ${clock12(e.start)} to ${clock12(e.end)}\n${detailOf(e)}`
    });
    const mark = h('span', { class: 'wk-mark' });
    mark.innerHTML = (e.done ? TICK : '') + (e.locked ? LOCK : '');
    el.append(mark, h('b', {}, labelOf(e)));
    if (ht >= 34) el.append(h('span', {}, `${clock(e.start)} to ${clock(e.end)}`));
    if (ht >= 62) el.append(h('span', { class: 'wk-sub' }, detailOf(e)));
    if (canResize) el.append(h('i', { class: 'wk-rs', 'aria-hidden': 'true' }));
    el.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelect(e.key); } });
    el.addEventListener('pointerdown', ev => startDrag(ev, e, el, canResize));
    colEl.append(el);
  };

  const startDrag = (ev, e, el, canResize) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const resizing = canResize && ev.target.classList.contains('wk-rs');
    const rects = cols.map(d => [d, colEls.get(d).getBoundingClientRect()]);
    const from = { x: ev.clientX, y: ev.clientY, start: e.start, end: e.end, date: e.date };
    let moved = false, next = { date: e.date, start: e.start, end: e.end };
    const locked = e.locked;
    try { el.setPointerCapture(ev.pointerId); } catch (err) { /* synthetic pointer */ }
    const move = m => {
      const dx = m.clientX - from.x, dy = m.clientY - from.y;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (locked) return;
      if (!moved) { moved = true; el.classList.add('drag'); }
      const dMin = Math.round(dy / pm / SNAP) * SNAP, dur = from.end - from.start;
      if (resizing) {
        next = { date: from.date, start: from.start, end: Math.max(from.start + SNAP, Math.min(1440, from.end + dMin)) };
        el.style.height = `${Math.max(14, (next.end - next.start) * pm - 2)}px`;
      } else {
        const s = Math.max(0, Math.min(1440 - dur, from.start + dMin));
        const over = rects.find(([, r]) => m.clientX >= r.left && m.clientX <= r.right);
        next = { date: over ? over[0] : from.date, start: s, end: s + dur };
        el.style.top = `${y(s)}px`;
        // Slide across to the day under the pointer. The block stays in its own column until the drop,
        // because moving it between parents would make the browser release the pointer.
        const here = rects.find(([d]) => d === from.date), there = rects.find(([d]) => d === next.date);
        el.style.transform = `translateX(${there && here ? there[1].left - here[1].left : 0}px)`;
      }
      el.dataset.drag = `${clock(next.start)} to ${clock(next.end)}`;
    };
    const end = m => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
      el.classList.remove('drag'); delete el.dataset.drag; el.style.transform = '';
      if (m.type === 'pointercancel') { onCommit(null); return; }
      if (!moved) { onSelect(e.key); return; }
      if (next.date === from.date && next.start === from.start && next.end === from.end) { onCommit(null); return; }
      onCommit(e, next);
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    ev.preventDefault();
  };

  for (const d of cols) {
    const w = cfg.windows[weekdayOf(d)], c = cls[d];
    const col = h('div', { class: 'wk-col' + (d === today ? ' today' : ''), style: `height:${height}px`, 'data-date': d });
    colEls.set(d, col);
    for (let i = 0; i <= (hi - lo) / 60; i++) col.append(h('div', { class: 'wk-ln', style: `top:${i * HOUR_PX}px` }));
    if (!w.on) col.append(h('div', { class: 'wk-off', style: `top:0;height:${height}px` }, h('span', {}, 'off')));
    else {
      const ws = toMin(w.start), we = toMin(w.end);
      if (ws > lo) col.append(h('div', { class: 'wk-off', style: `top:0;height:${y(ws)}px` }));
      if (we < hi) col.append(h('div', { class: 'wk-off', style: `top:${y(we)}px;height:${height - y(we)}px` }));
      if (cfg.noStudyAfterClass && c.length) {
        const last = Math.max(...c.map(x => x.end));
        if (last < we) col.append(h('div', { class: 'wk-noaft', style: `top:${y(last)}px;height:${y(we) - y(last)}px` }, h('span', {}, 'no study after class')));
      }
    }
    for (const x of c) col.append(h('div', { class: 'wk-blk wk-cls', style: `top:${y(x.start)}px;height:${(x.end - x.start) * pm - 2}px`, title: `${x.name} ${clock12(x.start)} to ${clock12(x.end)}${x.room ? ' · ' + x.room : ''}` },
      h('b', {}, x.name), (x.end - x.start) * pm >= 34 ? h('span', {}, `${clock(x.start)} to ${clock(x.end)}`) : null));
    if (d === today && nowMin != null && nowMin >= lo && nowMin <= hi) col.append(h('div', { class: 'wk-now', style: `top:${y(nowMin)}px` }));
    body.append(col);
  }
  for (const e of mine) if (e.timed) makeBlock(e, colEls.get(e.date));

  const grid = `grid-template-columns:44px repeat(${cols.length},minmax(96px,1fr))`;
  return h('div', { class: 'wk-scroll' }, h('div', { class: 'wk', style: grid },
    h('div', {}), ...heads, axis, ...[...body.children].map(c => c)));
}
