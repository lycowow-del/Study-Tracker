// PDF page view for the notes reader: continuous scroll, zoom, and annotation tools
// modelled on the Edge PDF viewer. It owns its own DOM and never asks the reader page to redraw,
// so choosing a tool, a colour or a mark does not rebuild the page or move the scroll.
//
// Layers on every page, bottom to top:
//   canvas (the page pixels)  ->  under-svg (highlights and underlines, multiplied onto the page)
//   ->  text layer (selectable words)  ->  over-svg (pen, shapes, note pins, selection outline)
// Marks are stored in 0..1 of the page box (see annots.js), so they hold at any zoom.
import { h } from './ui.js';
import {
  COLORS, INK, PEN_WIDTHS, PIN, colorHex, inkHex, normRect, normPoint, pxRect, pxPoint, cornerBox,
  newId, marksOfPage, pageMarkCount, rdp, smoothPath, mergeLineRects, markBox, hitMark, topHit
} from './annots.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const K = 96 / 72;                                   // 100% on the zoom label = 96 dpi, like Edge
const ZOOMS = [50, 67, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400];
const DRAW = ['pen', 'rect', 'ellipse', 'eraser', 'note'];
const r4 = v => Math.round(v * 10000) / 10000;

const ICONS = {
  select: ['M5 3l13 9-6 1.5L9 20z'],
  highlight: ['M9 15l6-7 4 4-6 7H9z', 'M5 21h8', 'M15 8l2-2.5 4 4-2 2.5'],
  underline: ['M7 4v7a5 5 0 0010 0V4', 'M5 20h14'],
  pen: ['M4 20l1-4L16 5l3 3L8 19z', 'M14 7l3 3'],
  eraser: ['M5 15l8-9 6 5-6 8H8z', 'M12 19h8'],
  note: ['M4 5h16v11h-9l-5 4v-4H4z'],
  rect: ['M4 6h16v12H4z'],
  ellipse: ['M3 12a9 6 0 1018 0a9 6 0 10-18 0'],
  undo: ['M9 14L4 9l5-5', 'M4 9h9a6 6 0 010 12h-3'],
  redo: ['M15 14l5-5-5-5', 'M20 9h-9a6 6 0 000 12h3'],
  prev: ['M15 5l-7 7 7 7'], next: ['M9 5l7 7-7 7'],
  minus: ['M5 12h14'], plus: ['M12 5v14', 'M5 12h14'],
  fit: ['M4 12h16', 'M8 8l-4 4 4 4', 'M16 8l4 4-4 4'],
  full: ['M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'],
  unfull: ['M9 4v5H4', 'M15 4v5h5', 'M9 20v-5H4', 'M15 20v-5h5'],
  copy: ['M8 8h11v12H8z', 'M5 16V4h11'],
  trash: ['M5 7h14', 'M9 7V4h6v3', 'M7 7l1 13h8l1-13'],
  edit: ['M4 20l1-4L16 5l3 3L8 19z'],
  search: ['M11 4a7 7 0 100 14 7 7 0 000-14z', 'M20 20l-4-4'],
  up: ['M5 15l7-7 7 7'], down: ['M5 9l7 7 7-7'], close: ['M6 6l12 12', 'M18 6L6 18']
};
const icon = name => {
  const s = svgEl('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
  for (const d of ICONS[name] || []) s.append(svgEl('path', { d }));
  return s;
};

const TOOL_LIST = [
  ['select', 'Select (V)'], ['highlight', 'Highlight (H)'], ['underline', 'Underline (U)'], ['pen', 'Draw (P)'],
  ['eraser', 'Erase (E)'], ['note', 'Note (N)'], ['rect', 'Box (R)'], ['ellipse', 'Oval (O)']
];
const HINTS = {
  select: 'Drag over words to select them and pick a colour. Press a mark to select it.',
  highlight: 'Drag over words to highlight them.',
  underline: 'Drag over words to underline them.',
  pen: 'Draw with the mouse, a pen or one finger.',
  eraser: 'Drag across marks to erase them.',
  note: 'Press the page to add a note. Press a pin to read it.',
  rect: 'Drag to draw a box. Hold Shift for a square.',
  ellipse: 'Drag to encircle something. Hold Shift for a circle.'
};

// A shared canvas to measure text, so each text-layer word can be stretched to its real width.
let mctx = null;
const measure = (font, str) => {
  if (!mctx) mctx = document.createElement('canvas').getContext('2d');
  if (mctx.font !== font) mctx.font = font;
  return mctx.measureText(str).width;
};

export function createPdfViewer({ pdf, pdfjs, annots = [], onChange = () => {}, startPage = 1 }) {
  const S = {
    scale: 1.2, fit: 'width', tool: 'select', hl: 'yellow', ink: 'red', pw: 1,
    annots: Array.isArray(annots) ? annots.slice() : [], sel: '', undo: [], redo: [],
    pages: [], cur: Math.max(1, startPage), full: false, ready: false, destroyed: false,
    down: null, ink_: null, pinch: null, note: null, draft: null, lastType: 'mouse', top: 0
  };

  // ---------- DOM ----------
  const pageInput = h('input', { class: 'pv-pg', type: 'number', min: 1, value: 1, 'aria-label': 'Page number', inputmode: 'numeric' });
  const pageTotal = h('span', { class: 'pv-tot' }, '/ …');
  const zoomLabel = h('button', { class: 'pv-zv', type: 'button', title: 'Fit to width' }, '100%');
  const btn = (name, title, fn, cls = '') => {
    const b = h('button', { type: 'button', class: 'pv-btn ' + cls, title, 'aria-label': title }, icon(name));
    b.addEventListener('mousedown', e => e.preventDefault());   // keep a text selection alive
    b.addEventListener('click', fn);
    return b;
  };
  const prevBtn = btn('prev', 'Previous page', () => goTo(S.cur - 1, true));
  const nextBtn = btn('next', 'Next page', () => goTo(S.cur + 1, true));
  const zoomOut = btn('minus', 'Zoom out', () => zoomStep(-1));
  const zoomIn = btn('plus', 'Zoom in', () => zoomStep(1));
  const fitBtn = btn('fit', 'Fit to width / whole page', () => { S.fit = S.fit === 'width' ? 'page' : 'width'; refit(); syncBar(); });
  const toolBtns = TOOL_LIST.map(([id, title]) => { const b = btn(id, title, () => setTool(id), 'pv-tool'); b.dataset.tool = id; return b; });
  const pal = h('div', { class: 'pv-pal' });
  const widths = h('div', { class: 'pv-w' }, ...PEN_WIDTHS.map((w, i) => {
    const b = h('button', { type: 'button', class: 'pv-wd', title: 'Line thickness ' + (i + 1), 'aria-label': 'Line thickness ' + (i + 1) }, h('i', { style: `height:${Math.max(2, w * 1.3)}px` }));
    b.addEventListener('click', () => { S.pw = i; syncBar(); });
    return b;
  }));
  const undoBtn = btn('undo', 'Undo (Ctrl+Z)', () => undo());
  const redoBtn = btn('redo', 'Redo (Ctrl+Y)', () => redo());
  const fullBtn = btn('full', 'Full screen', () => setFull(!S.full));
  const findBtn = btn('search', 'Find in document (Ctrl+F)', () => openFind());
  const grp = (...k) => h('div', { class: 'pv-grp' }, ...k);
  const bar = h('div', { class: 'pv-bar' },
    grp(prevBtn, pageInput, pageTotal, nextBtn), grp(zoomOut, zoomLabel, zoomIn, fitBtn),
    grp(...toolBtns), grp(pal, widths), grp(undoBtn, redoBtn), grp(findBtn, fullBtn));
  const pagesBox = h('div', { class: 'pv-pages' }, h('p', { class: 'pv-loading' }, 'Opening the pages…'));
  const scroller = h('div', { class: 'pv-scroll', tabindex: '0' }, pagesBox);
  const float = h('div', { class: 'pv-float', hidden: true });
  const hint = h('p', { class: 'pv-hint' });
  const findIn = h('input', { class: 'pv-fi', type: 'search', placeholder: 'Find in document', 'aria-label': 'Find in document', autocomplete: 'off', spellcheck: 'false' });
  const findCount = h('span', { class: 'pv-fc' });
  const findBar = h('div', { class: 'pv-find-bar', hidden: true }, findIn, findCount,
    btn('up', 'Previous match (Shift+Enter)', () => stepFind(-1)), btn('down', 'Next match (Enter)', () => stepFind(1)), btn('close', 'Close (Esc)', () => closeFind()));
  const body = h('div', { class: 'pv-body' }, scroller, findBar);
  const el = h('div', { class: 'pv t-select' }, bar, body, hint, float);

  // ---------- helpers ----------
  const pageOfEl = node => { const pe = node && node.closest ? node.closest('.pv-page') : null; return pe ? S.pages[Number(pe.dataset.n) - 1] : null; };
  const unitsAt = (p, ev, b = p.el.getBoundingClientRect()) => ({ x: (ev.clientX - b.left) / b.width * p.w, y: (ev.clientY - b.top) / b.height * p.h });
  const isTyping = t => !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable));
  const palette = () => (['pen', 'rect', 'ellipse'].includes(S.tool) ? 'ink' : 'hl');
  const emit = () => { try { onChange(S.annots); } catch (e) { /* the reader reports save errors itself */ } };

  // ---------- layout and zoom ----------
  function layout() {
    for (const p of S.pages) {
      p.el.style.width = (p.w * S.scale).toFixed(2) + 'px';
      p.el.style.height = (p.h * S.scale).toFixed(2) + 'px';
      if (p.text) p.text.style.transform = `scale(${S.scale})`;
    }
  }

  function fitScale(mode) {
    const p = S.pages[0]; if (!p) return S.scale;
    const w = scroller.clientWidth - 24, hh = scroller.clientHeight - 24;
    if (w < 80) return S.scale;
    const byW = w / p.w;
    return clamp(mode === 'page' ? Math.min(byW, hh / p.h) : Math.min(byW, 2.4), 0.3, 6);
  }

  function refit() {
    if (!S.fit) return;
    const ns = fitScale(S.fit);
    if (Math.abs(ns - S.scale) > 0.001) setScale(ns, null, null, true);
  }

  // Zoom around a point so the words under the cursor stay put.
  function setScale(ns, cx, cy, keepFit = false) {
    ns = clamp(ns, 0.3, 6);
    if (!keepFit) S.fit = null;
    if (!S.pages.length || Math.abs(ns - S.scale) < 0.0005) { S.scale = ns; syncBar(); return; }
    const r = scroller.getBoundingClientRect();
    const ay = cy == null ? r.top + r.height / 2 : cy, ax = cx == null ? r.left + r.width / 2 : cx;
    const y = scroller.scrollTop + (ay - r.top);
    let anchor = S.pages[0], fy = 0;
    for (const p of S.pages) { if (p.el.offsetTop <= y) anchor = p; else break; }
    fy = (y - anchor.el.offsetTop) / anchor.el.offsetHeight;
    const x = scroller.scrollLeft + (ax - r.left), ratio = ns / S.scale;
    S.scale = ns;
    layout();
    scroller.scrollTop = anchor.el.offsetTop + fy * anchor.el.offsetHeight - (ay - r.top);
    scroller.scrollLeft = x * ratio - (ax - r.left);
    scheduleSharpen();
    syncBar(); updateFloat();
  }

  const zoomStep = dir => {
    const pct = S.scale / K * 100;
    const next = dir > 0 ? ZOOMS.find(z => z > pct + 0.5) : [...ZOOMS].reverse().find(z => z < pct - 0.5);
    if (next) setScale(next / 100 * K);
  };

  // The canvas is stretched by CSS while zooming, then redrawn sharp once the zoom settles.
  let sharpT = 0;
  function scheduleSharpen() {
    clearTimeout(sharpT);
    sharpT = setTimeout(() => { for (const p of S.pages) if (p.built && p.rs !== S.scale) renderCanvas(p); }, 160);
  }

  // ---------- page building ----------
  async function renderCanvas(p) {
    if (!p.built || S.destroyed) return;
    const tok = p.tok = (p.tok || 0) + 1;
    if (p.task) { try { p.task.cancel(); } catch (e) { /* already done */ } }
    const scale = S.scale;
    let k = scale * Math.min(window.devicePixelRatio || 1, 2.5);
    if (p.w * p.h * k * k > 16e6) k = Math.sqrt(16e6 / (p.w * p.h));
    const vp = p.page.getViewport({ scale: k });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width)); canvas.height = Math.max(1, Math.floor(vp.height));
    canvas.className = 'pv-canvas';
    try {
      p.task = p.page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
      await p.task.promise;
    } catch (e) { return; }                         // cancelled by a newer render or the page was freed
    if (!p.built || tok !== p.tok) return;
    if (p.canvas) p.canvas.remove();
    p.canvas = canvas; p.rs = scale;
    p.el.prepend(canvas);
    p.el.classList.add('ready');
  }

  async function fillText(p) {
    let tc = p.tc;
    if (!tc) { try { tc = p.tc = await p.page.getTextContent(); } catch (e) { return; } }
    if (!p.built || p.textDone) return;
    const frag = document.createDocumentFragment();
    let lastFont = '';
    p.spanOf = [];
    for (let idx = 0; idx < tc.items.length; idx++) {
      const it = tc.items[idx];
      const str = it.str;
      if (!str || !it.transform) continue;
      const tx = pdfjs.Util.transform(p.vp.transform, it.transform);
      const fh = Math.hypot(tx[2], tx[3]);
      if (!(fh > 0.5)) continue;
      const st = tc.styles[it.fontName] || {};
      const ascent = st.ascent ? st.ascent * fh : st.descent ? (1 + st.descent) * fh : fh;
      const ang = Math.atan2(tx[1], tx[0]);
      let left = tx[4], top = tx[5] - ascent;
      if (ang !== 0) { left = tx[4] + ascent * Math.sin(ang); top = tx[5] - ascent * Math.cos(ang); }
      const family = st.fontFamily || 'sans-serif';
      const span = document.createElement('span');
      span.textContent = str; p.spanOf[idx] = span;
      span.style.left = left.toFixed(2) + 'px'; span.style.top = top.toFixed(2) + 'px';
      span.style.fontSize = fh.toFixed(2) + 'px'; span.style.fontFamily = family;
      // Stretch each word to the width the PDF gave it, so the selection hugs the real glyphs.
      let tf = ang !== 0 ? `rotate(${ang.toFixed(4)}rad)` : '';
      if (it.width > 0) {
        const font = fh.toFixed(2) + 'px ' + family;
        const w = measure(font, str); lastFont = font;
        if (w > 0) { const k = it.width / w; if (Math.abs(k - 1) > 0.005) tf += ` scaleX(${k.toFixed(4)})`; }
      }
      if (tf) span.style.transform = tf;
      frag.append(span);
      if (it.hasEOL) frag.append(document.createElement('br'));
    }
    void lastFont;
    p.text.append(frag, h('div', { class: 'eoc' }));
    p.textDone = true;
  }

  function build(p) {
    if (p.built || S.destroyed) return;
    p.built = true; p.textDone = false; p.rs = 0;
    p.under = svgEl('svg', { class: 'pv-under', viewBox: `0 0 ${p.w} ${p.h}`, preserveAspectRatio: 'none' });
    p.finds = svgEl('svg', { class: 'pv-under pv-find', viewBox: `0 0 ${p.w} ${p.h}`, preserveAspectRatio: 'none' });
    p.text = h('div', { class: 'pv-text' });
    p.text.style.width = p.w + 'px'; p.text.style.height = p.h + 'px'; p.text.style.transform = `scale(${S.scale})`;
    p.over = svgEl('svg', { class: 'pv-over', viewBox: `0 0 ${p.w} ${p.h}`, preserveAspectRatio: 'none' });
    p.el.append(p.under, p.finds, p.text, p.over);
    // Words: a press on the text layer stretches the end-of-content guard so a drag never jumps.
    p.text.addEventListener('pointerdown', () => { p.text.classList.add('selecting'); });
    bindInk(p);
    paintMarks(p);
    fillText(p).then(() => paintFind(p));
    renderCanvas(p);
  }

  function unbuild(p) {
    if (!p.built) return;
    if (S.note && S.note.m.page === p.n) return;     // keep a page open while a note is being typed
    if (p.task) { try { p.task.cancel(); } catch (e) { /* done */ } }
    p.built = false; p.tok = (p.tok || 0) + 1;
    p.el.replaceChildren(); p.el.classList.remove('ready');
    p.canvas = p.under = p.over = p.text = p.finds = null; p.spanOf = null;
  }

  // ---------- marks ----------
  const marksFor = p => marksOfPage(S.annots, p.n).concat(S.draft && S.draft.page === p.n ? [S.draft] : []);

  function markNode(m, p) {
    const g = svgEl('g', { 'data-id': m.id });
    const box = { w: p.w, h: p.h };
    if (m.type === 'highlight' || m.type === 'underline') {
      for (const r of m.rects || []) {
        const q = pxRect(r, box);
        if (m.type === 'highlight') g.append(svgEl('rect', { x: q.x, y: q.y, width: q.w, height: q.h, rx: 1.2, fill: colorHex(m.color), 'fill-opacity': '0.92' }));
        else g.append(svgEl('rect', { x: q.x, y: q.y + q.h * 0.86, width: q.w, height: Math.max(1, q.h * 0.075), fill: inkHex(m.color) }));
      }
    } else if (m.type === 'pen') {
      const pts = (m.path || []).map(pt => pxPoint(pt, box));
      if (pts.length) g.append(svgEl('path', { d: smoothPath(pts), fill: 'none', stroke: inkHex(m.color), 'stroke-width': m.w || 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    } else if (m.type === 'rect' || m.type === 'ellipse') {
      const r = (m.rects || [])[0];
      if (r) {
        const q = pxRect(r, box), a = { fill: 'none', stroke: inkHex(m.color), 'stroke-width': m.w || 2, 'stroke-linejoin': 'round' };
        g.append(m.type === 'rect' ? svgEl('rect', { x: q.x, y: q.y, width: q.w, height: q.h, ...a })
          : svgEl('ellipse', { cx: q.x + q.w / 2, cy: q.y + q.h / 2, rx: Math.max(1, q.w / 2), ry: Math.max(1, q.h / 2), ...a }));
      }
    } else if (m.type === 'note') {
      const r = (m.rects || [])[0];
      if (r) {
        const q = pxRect(r, box);
        g.setAttribute('transform', `translate(${q.x.toFixed(2)} ${q.y.toFixed(2)})`);
        g.setAttribute('class', 'pv-pin');
        g.append(svgEl('path', { d: `M0 0H${PIN}V${PIN * 0.7}L${PIN * 0.7} ${PIN}H0Z`, fill: colorHex(m.color), stroke: '#a8741a', 'stroke-width': 1, 'stroke-linejoin': 'round' }));
        g.append(svgEl('path', { d: `M${PIN * 0.7} ${PIN}V${PIN * 0.7}H${PIN}`, fill: 'none', stroke: '#a8741a', 'stroke-width': 1 }));
        g.append(svgEl('path', { d: `M4 6H16M4 10H13`, fill: 'none', stroke: '#7a4b00', 'stroke-width': 1.3, 'stroke-linecap': 'round' }));
        const t = svgEl('title'); t.textContent = m.note || 'Note'; g.append(t);
      }
    }
    return g;
  }

  function paintMarks(p) {
    if (!p.built) return;
    const under = [], over = [];
    for (const m of marksFor(p)) (m.type === 'highlight' || m.type === 'underline' ? under : over).push(markNode(m, p));
    p.under.replaceChildren(...under);
    const sel = S.sel && marksFor(p).find(m => m.id === S.sel);
    if (sel) {
      const b = markBox(sel, p.w, p.h);
      if (b) over.push(svgEl('rect', { class: 'pv-selbox', x: b.x - 3, y: b.y - 3, width: b.w + 6, height: b.h + 6, rx: 2 }));
    }
    p.over.replaceChildren(...over);
  }

  const repaint = pages => { for (const n of new Set(pages)) { const p = S.pages[n - 1]; if (p) paintMarks(p); } };

  // ---------- history ----------
  function run(op, fwd) {
    if (op.t === 'add') {
      S.annots = fwd ? [...S.annots, ...op.marks] : S.annots.filter(m => !op.marks.some(x => x.id === m.id));
      repaint(op.marks.map(m => m.page));
    } else if (op.t === 'del') {
      if (fwd) S.annots = S.annots.filter(m => !op.marks.some(x => x.m.id === m.id));
      else { const next = S.annots.slice(); for (const x of [...op.marks].reverse()) next.splice(Math.min(x.i, next.length), 0, x.m); S.annots = next; }
      repaint(op.marks.map(x => x.m.page));
    } else if (op.t === 'edit') {
      const to = fwd ? op.after : op.before;
      S.annots = S.annots.map(m => (m.id === to.id ? to : m));
      repaint([to.page]);
    }
    if (S.sel && !S.annots.some(m => m.id === S.sel)) S.sel = '';
    emit(); syncBar(); updateFloat();
  }
  function commit(op) { S.undo.push(op); if (S.undo.length > 300) S.undo.shift(); S.redo = []; run(op, true); }
  function undo() { const op = S.undo.pop(); if (!op) return; S.redo.push(op); run(op, false); }
  function redo() { const op = S.redo.pop(); if (!op) return; S.undo.push(op); run(op, true); }
  const addMarks = marks => { if (marks.length) commit({ t: 'add', marks }); };
  const delMark = id => { const i = S.annots.findIndex(m => m.id === id); if (i > -1) commit({ t: 'del', marks: [{ m: S.annots[i], i }] }); };
  const editMark = (before, after) => commit({ t: 'edit', before, after });

  // ---------- text selection -> marks ----------
  function selectionByPage() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return [];
    const range = sel.getRangeAt(0), out = [];
    for (const p of S.pages) {
      if (!p.built || !p.text || !range.intersectsNode(p.text)) continue;
      const walker = document.createTreeWalker(p.text, NodeFilter.SHOW_TEXT);
      const rects = [];
      for (let nd = walker.nextNode(); nd; nd = walker.nextNode()) {
        if (!range.intersectsNode(nd)) continue;
        const rr = document.createRange(); rr.selectNodeContents(nd);
        if (nd === range.startContainer) rr.setStart(nd, range.startOffset);
        if (nd === range.endContainer) rr.setEnd(nd, range.endOffset);
        for (const c of rr.getClientRects()) if (c.width > 0.5 && c.height > 0.5) rects.push(c);
      }
      if (!rects.length) continue;
      const b = p.el.getBoundingClientRect();
      const norm = rects.map(c => ({ x: (c.left - b.left) / b.width, y: (c.top - b.top) / b.height, w: c.width / b.width, h: c.height / b.height }));
      out.push({ p, rects: mergeLineRects(norm) });
    }
    return out;
  }

  function markFromSelection(type, color) {
    const entries = selectionByPage();
    if (!entries.length) return false;
    const at = new Date().toISOString();
    addMarks(entries.map(e => ({ id: newId(), page: e.p.n, type, color, rects: e.rects.map(r => [r4(r.x), r4(r.y), r4(r.w), r4(r.h)]), at })));
    const sel = window.getSelection(); if (sel) sel.removeAllRanges();
    return true;
  }

  // ---------- floating bars ----------
  const hideFloat = () => { float.hidden = true; float.replaceChildren(); float.dataset.mode = ''; };

  // Buttons in the float act on pointer-up, so a tap never clears the text selection first.
  const fbtn = (child, title, fn, cls = '') => {
    const b = h('button', { type: 'button', class: 'pv-fb ' + cls, title, 'aria-label': title }, child);
    let fired = false;
    b.addEventListener('pointerdown', e => e.preventDefault());
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('pointerup', e => { e.preventDefault(); fired = true; fn(); });
    b.addEventListener('click', () => { if (fired) { fired = false; return; } fn(); });
    return b;
  };
  const swatch = (hex, label, on, fn) => fbtn(h('span', { class: 'pv-sw' + (on ? ' on' : ''), style: 'background:' + hex }), label, fn);

  function placeFloat(cx, top, bottom) {
    float.hidden = false;
    const sr = scroller.getBoundingClientRect();
    if (bottom < sr.top || top > sr.bottom) { float.hidden = true; return; }
    const w = float.offsetWidth, hh = float.offsetHeight;
    const x = clamp(cx - w / 2, 6, window.innerWidth - w - 6);
    let y = top - hh - 8;
    if (y < sr.top + 4) y = bottom + 8;
    float.style.left = x + 'px'; float.style.top = clamp(y, 4, window.innerHeight - hh - 4) + 'px';
  }

  function showTextBar(range) {
    const rects = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1);
    if (!rects.length) return hideFloat();
    float.dataset.mode = 'text';
    float.replaceChildren(
      ...COLORS.map(c => swatch(c.hex, 'Highlight ' + c.id, false, () => { S.hl = c.id; markFromSelection('highlight', c.id); syncBar(); })),
      h('i', { class: 'pv-sep' }),
      fbtn(icon('underline'), 'Underline', () => markFromSelection('underline', S.hl)),
      fbtn(icon('copy'), 'Copy', () => { try { navigator.clipboard.writeText(String(window.getSelection())); } catch (e) { document.execCommand('copy'); } }));
    const first = rects[0], last = rects[rects.length - 1];
    placeFloat((first.left + Math.min(first.right + 120, last.right)) / 2, first.top, last.bottom);
  }

  function showMarkBar() {
    const m = S.annots.find(x => x.id === S.sel); const p = m && S.pages[m.page - 1];
    if (!m || !p || !p.built) return hideFloat();
    const b = markBox(m, p.w, p.h); if (!b) return hideFloat();
    const pr = p.el.getBoundingClientRect(), s = S.scale;
    const pal2 = (m.type === 'highlight' || m.type === 'note') ? COLORS : m.type === 'underline' ? COLORS : INK;
    float.dataset.mode = 'mark';
    float.replaceChildren(
      ...pal2.map(c => swatch(c.hex, 'Colour ' + c.id, m.color === c.id, () => { if (m.color !== c.id) editMark(m, { ...m, color: c.id }); })),
      h('i', { class: 'pv-sep' }),
      ...(m.type === 'note' ? [fbtn(icon('edit'), 'Edit note', () => openNote(S.annots.find(x => x.id === m.id) || m, false))] : []),
      fbtn(icon('trash'), 'Delete (Del)', () => delMark(m.id), 'danger'));
    placeFloat(pr.left + (b.x + b.w / 2) * s, pr.top + b.y * s, pr.top + (b.y + b.h) * s);
  }

  function inViewer(sel) {
    const n = sel && sel.anchorNode; const e = n && (n.nodeType === 1 ? n : n.parentElement);
    return !!(e && e.closest && e.closest('.pv-text') && scroller.contains(e));
  }

  let autoT = 0;
  function updateFloat() {
    clearTimeout(autoT);
    if (S.destroyed || !el.isConnected) return hideFloat();
    if (S.ink_ || S.note || S.pinch || S.down) return hideFloat();
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount && inViewer(sel)) {
      if (S.tool === 'highlight' || S.tool === 'underline') {
        autoT = setTimeout(() => { if (markFromSelection(S.tool, S.hl)) hideFloat(); }, S.lastType === 'touch' ? 450 : 0);
        return hideFloat();
      }
      if (S.tool === 'select') return showTextBar(sel.getRangeAt(0));
      return hideFloat();
    }
    if (S.sel) return showMarkBar();
    hideFloat();
  }

  // ---------- notes ----------
  // A note pin wins over any mark drawn on top of it, so it can always be opened.
  const noteHit = (p, pt) => marksOfPage(S.annots, p.n).filter(m => m.type === 'note').reverse().find(m => hitMark(m, pt, p.w, p.h, 6 / S.scale)) || null;
  function noteAt(p, pt) {
    const hit = noteHit(p, pt);
    if (hit) { S.sel = hit.id; paintMarks(p); openNote(hit, false); return; }
    const r = normRect({ x: pt.x - PIN / 2, y: pt.y - PIN / 2, w: PIN, h: PIN }, { w: p.w, h: p.h });
    if (!r) return;
    S.sel = '';
    openNote({ id: newId(), page: p.n, type: 'note', color: S.hl, rects: [r], note: '', at: new Date().toISOString() }, true);
  }

  function openNote(m, isNew) {
    closeNote(true);
    const p = S.pages[m.page - 1]; if (!p || !p.built) return;
    hideFloat();
    if (isNew) { S.draft = m; paintMarks(p); }
    const ta = h('textarea', { class: 'pv-note-ta', rows: 4, placeholder: 'Type a note…', 'aria-label': 'Note text' });
    ta.value = m.note || '';
    const state = S.note = { m: { ...m }, isNew, orig: isNew ? null : m, pop: null, p };
    const sw = h('div', { class: 'pv-note-sw' }, ...COLORS.map(c => {
      const b = h('button', { type: 'button', class: 'pv-sw' + (state.m.color === c.id ? ' on' : ''), title: c.id, 'aria-label': 'Colour ' + c.id, style: 'background:' + c.hex });
      b.addEventListener('click', () => {
        state.m = { ...state.m, color: c.id };
        sw.querySelectorAll('.pv-sw').forEach(x => x.classList.toggle('on', x === b));
        if (isNew) { S.draft = { ...S.draft, color: c.id }; paintMarks(p); }
      });
      return b;
    }));
    const done = h('button', { type: 'button', class: 'pv-ok' }, 'Done');
    done.addEventListener('click', () => closeNote(true));
    const del = h('button', { type: 'button', class: 'pv-btn danger', title: 'Delete note', 'aria-label': 'Delete note' }, icon('trash'));
    del.addEventListener('click', () => closeNote(false, true));
    const pop = state.pop = h('div', { class: 'pv-pop' }, ta, h('div', { class: 'pv-pop-row' }, sw, h('span', { style: 'flex:1' }), isNew ? null : del, done));
    ta.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); closeNote(false); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); closeNote(true); }
    });
    const b = markBox(m, p.w, p.h), s = S.scale, pw = p.el.clientWidth, popW = Math.min(260, pw - 12);
    pop.style.width = popW + 'px';
    let left = (b.x + PIN + 6) * s;
    if (left + popW > pw - 4) left = Math.max(6, (b.x - 6) * s - popW);
    pop.style.left = left + 'px'; pop.style.top = Math.max(4, b.y * s - 4) + 'px';
    p.el.append(pop);
    // Make sure the whole box is on screen, whatever part of the page the pin is on.
    const pr2 = pop.getBoundingClientRect(), sr2 = scroller.getBoundingClientRect();
    if (pr2.bottom > sr2.bottom - 8) scroller.scrollBy({ top: pr2.bottom - sr2.bottom + 14 });
    else if (pr2.top < sr2.top + 4) scroller.scrollBy({ top: pr2.top - sr2.top - 14 });
    setTimeout(() => ta.focus({ preventScroll: true }), 0);
    state.off = ev => { if (!pop.contains(ev.target)) closeNote(true); };
    document.addEventListener('pointerdown', state.off, true);
  }

  function closeNote(save, remove = false) {
    const st = S.note; if (!st) return;
    S.note = null;
    document.removeEventListener('pointerdown', st.off, true);
    const text = st.pop.querySelector('textarea').value.trim();
    st.pop.remove();
    S.draft = null;
    if (st.isNew) {
      if (save && text) addMarks([{ ...st.m, note: text }]);
      else paintMarks(st.p);
    } else if (remove) delMark(st.orig.id);
    else if (save) {
      const cur = S.annots.find(x => x.id === st.orig.id) || st.orig;
      const after = { ...cur, note: text || cur.note, color: st.m.color };
      if (after.note !== cur.note || after.color !== cur.color) editMark(cur, after);
    }
    paintMarks(st.p);
    updateFloat();
  }

  // ---------- pen, shapes, eraser ----------
  function eraseSeg(st, a, b) {
    const p = st.p, R = 6 / S.scale;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (R / 2)));
    let hit = false;
    for (let i = 0; i <= n; i++) {
      const q = { x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n };
      for (const m of marksOfPage(S.annots, p.n)) {
        if (!hitMark(m, q, p.w, p.h, R)) continue;
        st.batch.push({ m, i: S.annots.findIndex(x => x.id === m.id) });
        S.annots = S.annots.filter(x => x.id !== m.id); hit = true;
      }
    }
    if (hit) { if (S.sel && !S.annots.some(m => m.id === S.sel)) S.sel = ''; paintMarks(p); emit(); }
  }

  function paintInk(st) {
    st.raf = 0;
    const hex = inkHex(S.ink), w = PEN_WIDTHS[S.pw];
    if (!st.node) {
      st.node = st.t === 'pen' ? svgEl('path', { fill: 'none', stroke: hex, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
        : st.t === 'rect' ? svgEl('rect', { fill: 'none', stroke: hex, 'stroke-width': w, 'stroke-linejoin': 'round' })
          : svgEl('ellipse', { fill: 'none', stroke: hex, 'stroke-width': w });
      st.p.over.append(st.node);
    }
    if (st.t === 'pen') { st.node.setAttribute('d', smoothPath(st.pts)); return; }
    const b = shapeBox(st);
    if (st.t === 'rect') { st.node.setAttribute('x', b.x); st.node.setAttribute('y', b.y); st.node.setAttribute('width', b.w); st.node.setAttribute('height', b.h); }
    else { st.node.setAttribute('cx', b.x + b.w / 2); st.node.setAttribute('cy', b.y + b.h / 2); st.node.setAttribute('rx', Math.max(0.5, b.w / 2)); st.node.setAttribute('ry', Math.max(0.5, b.h / 2)); }
  }

  function shapeBox(st) {
    let b = cornerBox(st.start, st.end || st.start);
    if (st.shift) {
      const sz = Math.max(b.w, b.h), e = st.end || st.start;
      b = { x: e.x < st.start.x ? st.start.x - sz : st.start.x, y: e.y < st.start.y ? st.start.y - sz : st.start.y, w: sz, h: sz };
    }
    return b;
  }

  function finishInk(cancelled) {
    const st = S.ink_; if (!st) return;
    S.ink_ = null;
    if (st.raf) cancelAnimationFrame(st.raf);
    if (st.node) st.node.remove();
    const { p } = st, box = { w: p.w, h: p.h };
    if (st.t === 'eraser') { if (st.batch.length) { S.undo.push({ t: 'del', marks: st.batch }); S.redo = []; syncBar(); } updateFloat(); return; }
    if (cancelled) return;
    const at = new Date().toISOString(), w = PEN_WIDTHS[S.pw];
    if (st.t === 'pen') {
      let pts = rdp(st.pts, 0.3);
      if (pts.length === 1) pts = [pts[0], { x: pts[0].x + 0.01, y: pts[0].y }];
      const path = pts.map(q => normPoint(q, box)).filter(Boolean);
      if (path.length > 1) addMarks([{ id: newId(), page: p.n, type: 'pen', color: S.ink, w, path, at }]);
    } else {
      const b = shapeBox(st);
      if (b.w < 3 || b.h < 3) return;
      const r = normRect(b, box);
      if (r) addMarks([{ id: newId(), page: p.n, type: st.t, color: S.ink, w, rects: [r], at }]);
    }
  }

  function bindInk(p) {
    const svg = p.over;
    svg.addEventListener('pointerdown', ev => {
      const t = S.tool;
      if (!DRAW.includes(t) || S.pinch || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      ev.preventDefault();
      closeNote(true);
      const b = p.el.getBoundingClientRect(), pt = unitsAt(p, ev, b);
      if (t === 'note') { noteAt(p, pt); return; }
      try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* not supported */ }
      const st = S.ink_ = { p, id: ev.pointerId, t, b, pts: [pt], start: pt, end: pt, last: pt, batch: [], raf: 0, node: null, shift: ev.shiftKey };
      if (t === 'eraser') eraseSeg(st, pt, pt);
      else st.raf = requestAnimationFrame(() => paintInk(st));
    });
    svg.addEventListener('pointermove', ev => {
      const st = S.ink_;
      if (!st || st.p !== p || ev.pointerId !== st.id) return;
      const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [];
      for (const e of evs.length ? evs : [ev]) {
        const q = { x: (e.clientX - st.b.left) / st.b.width * p.w, y: (e.clientY - st.b.top) / st.b.height * p.h };
        if (st.t === 'pen') { const l = st.pts[st.pts.length - 1]; if (Math.hypot(q.x - l.x, q.y - l.y) >= 0.7 / S.scale) st.pts.push(q); }
        else if (st.t === 'eraser') { eraseSeg(st, st.last, q); st.last = q; }
        else st.end = q;
      }
      st.shift = ev.shiftKey;
      if (st.t !== 'eraser' && !st.raf) st.raf = requestAnimationFrame(() => paintInk(st));
    });
    svg.addEventListener('pointerup', ev => { if (S.ink_ && S.ink_.p === p && ev.pointerId === S.ink_.id) finishInk(false); });
    svg.addEventListener('pointercancel', ev => { if (S.ink_ && S.ink_.p === p && ev.pointerId === S.ink_.id) finishInk(true); });
  }

  // ---------- tools and toolbar ----------
  function setTool(id) {
    if (S.tool === id) return;
    closeNote(true); finishInk(true);
    S.tool = id; S.sel = '';
    el.className = el.className.replace(/\bt-\w+/, 't-' + id);
    for (const p of S.pages) if (p.built) paintMarks(p);
    const sel = window.getSelection(); if (sel && !['select', 'highlight', 'underline'].includes(id)) sel.removeAllRanges();
    syncBar(); updateFloat();
  }

  function syncBar() {
    toolBtns.forEach(b => b.classList.toggle('on', b.dataset.tool === S.tool));
    const fam = palette();
    pal.replaceChildren(...(fam === 'ink' ? INK : COLORS).map(c => {
      const on = (fam === 'ink' ? S.ink : S.hl) === c.id;
      const b = h('button', { type: 'button', class: 'pv-sw' + (on ? ' on' : ''), title: c.id, 'aria-label': 'Colour ' + c.id, style: 'background:' + c.hex });
      b.addEventListener('mousedown', e => e.preventDefault());
      b.addEventListener('click', () => { if (fam === 'ink') S.ink = c.id; else S.hl = c.id; syncBar(); });
      return b;
    }));
    widths.style.display = ['pen', 'rect', 'ellipse'].includes(S.tool) ? '' : 'none';
    [...widths.children].forEach((b, i) => b.classList.toggle('on', i === S.pw));
    undoBtn.disabled = !S.undo.length; redoBtn.disabled = !S.redo.length;
    zoomLabel.textContent = Math.round(S.scale / K * 100) + '%';
    pageInput.value = S.cur; pageTotal.textContent = '/ ' + (S.pages.length || '…');
    prevBtn.disabled = S.cur <= 1; nextBtn.disabled = S.cur >= S.pages.length;
    fullBtn.replaceChildren(icon(S.full ? 'unfull' : 'full')); fullBtn.title = S.full ? 'Exit full screen (Esc)' : 'Full screen';
    const n = pageMarkCount(S.annots, S.cur);
    hint.textContent = (HINTS[S.tool] || '') + (n ? ` · ${n} mark${n === 1 ? '' : 's'} on page ${S.cur}` : '');
  }

  function setFull(on) {
    S.full = !!on;
    el.classList.toggle('full', S.full);
    document.body.classList.toggle('pv-lock', S.full);
    syncBar(); setTimeout(() => { refit(); updateFloat(); }, 30);
  }

  function goTo(n, smooth = false) {
    const p = S.pages[clamp(n, 1, S.pages.length || 1) - 1]; if (!p) return;
    scroller.scrollTo({ top: p.el.offsetTop - 10, behavior: smooth ? 'smooth' : 'auto' });
    S.cur = p.n; syncBar();
  }

  function trackPage() {
    const mid = scroller.scrollTop + scroller.clientHeight * 0.35;
    let cur = 1;
    for (const p of S.pages) { if (p.el.offsetTop <= mid) cur = p.n; else break; }
    if (cur !== S.cur) { S.cur = cur; if (document.activeElement !== pageInput) syncBar(); }
  }

  // ---------- find in document ----------
  const F = { q: '', matches: [], idx: -1, token: 0, timer: 0, byPage: new Map() };

  function indexText(p) {
    let str = ''; const segs = [];
    p.tc.items.forEach((it, i) => {
      if (!it.str) { if (it.hasEOL && str && !str.endsWith(' ')) str += ' '; return; }
      segs.push({ start: str.length, end: str.length + it.str.length, i });
      str += it.str;
      if (it.hasEOL) str += ' ';
    });
    p.ft = { s: str.toLowerCase(), segs };
  }

  let textAll = null;
  const loadAllText = () => textAll || (textAll = (async () => {
    for (const p of S.pages) {
      if (!p.tc) { try { p.tc = await p.page.getTextContent(); } catch (e) { p.tc = { items: [], styles: {} }; } }
      if (!p.ft) indexText(p);
    }
  })());

  function collect(q) {
    const ql = q.toLowerCase(), out = [];
    for (const p of S.pages) {
      if (!p.ft) continue;
      let from = 0, k;
      while ((k = p.ft.s.indexOf(ql, from)) > -1 && out.length < 3000) {
        const end = k + ql.length, pieces = [];
        for (const sg of p.ft.segs) {
          if (sg.end <= k) continue;
          if (sg.start >= end) break;
          pieces.push({ i: sg.i, a: Math.max(k, sg.start) - sg.start, b: Math.min(end, sg.end) - sg.start });
        }
        if (pieces.length) {
          const it = p.tc.items[pieces[0].i], tx = pdfjs.Util.transform(p.vp.transform, it.transform);
          out.push({ page: p.n, pieces, y: tx[5] - Math.hypot(tx[2], tx[3]) });
        }
        from = k + Math.max(1, ql.length);
      }
    }
    return out;
  }

  function paintFind(p) {
    if (!p.built || !p.finds) return;
    p.finds.replaceChildren();
    const list = F.byPage.get(p.n);
    if (!list || !p.textDone || !p.spanOf) return;
    const b = p.el.getBoundingClientRect();
    if (!b.width) return;
    for (const { m, mi } of list) {
      for (const pc of m.pieces) {
        const span = p.spanOf[pc.i]; if (!span || !span.firstChild) continue;
        const rg = document.createRange();
        try { rg.setStart(span.firstChild, pc.a); rg.setEnd(span.firstChild, pc.b); } catch (e) { continue; }
        for (const c of rg.getClientRects()) {
          if (c.width < 0.5) continue;
          p.finds.append(svgEl('rect', { class: mi === F.idx ? 'cur' : '', x: (c.left - b.left) / b.width * p.w, y: (c.top - b.top) / b.height * p.h, width: c.width / b.width * p.w, height: c.height / b.height * p.h, rx: 1.2 }));
        }
      }
    }
  }

  function repaintFind() {
    F.byPage = new Map();
    F.matches.forEach((m, mi) => { if (!F.byPage.has(m.page)) F.byPage.set(m.page, []); F.byPage.get(m.page).push({ m, mi }); });
    for (const p of S.pages) paintFind(p);
  }

  function findLabel() {
    findCount.textContent = !F.q ? '' : F.searching ? 'Searching…' : F.matches.length ? `${F.idx + 1} of ${F.matches.length}` : 'No results';
    findCount.classList.toggle('none', !!F.q && !F.searching && !F.matches.length);
  }

  function showMatch(i) {
    if (!F.matches.length) return;
    F.idx = (i + F.matches.length) % F.matches.length;
    const m = F.matches[F.idx], p = S.pages[m.page - 1];
    const top = p.el.offsetTop + m.y * S.scale - scroller.clientHeight * 0.3;
    scroller.scrollTo({ top: Math.max(0, top) });
    repaintFind(); findLabel();
  }

  async function runFind() {
    const q = findIn.value.trim(), tok = ++F.token;
    F.q = q;
    if (!q) { F.matches = []; F.idx = -1; F.searching = false; repaintFind(); findLabel(); return; }
    F.searching = true; findLabel();
    await loadAllText();
    if (tok !== F.token || S.destroyed) return;
    F.searching = false;
    F.matches = collect(q);
    const first = F.matches.findIndex(m => m.page >= S.cur);
    F.idx = -1;
    if (F.matches.length) showMatch(first < 0 ? 0 : first); else { repaintFind(); findLabel(); }
  }

  const stepFind = dir => { if (F.matches.length) showMatch(F.idx + dir); else if (findIn.value.trim()) runFind(); };

  function openFind() {
    findBar.hidden = false;
    const sel = String(window.getSelection() || '').trim();
    if (sel && sel.length <= 80 && !sel.includes('\n')) findIn.value = sel;
    findIn.focus(); findIn.select();
    if (findIn.value.trim()) runFind();
  }

  function closeFind() {
    findBar.hidden = true; F.token++; F.q = ''; F.matches = []; F.idx = -1; F.searching = false;
    repaintFind(); findLabel();
  }

  findIn.addEventListener('input', () => { clearTimeout(F.timer); F.timer = setTimeout(runFind, 160); });
  findIn.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(F.timer); if (F.q === findIn.value.trim() && F.matches.length) stepFind(e.shiftKey ? -1 : 1); else runFind(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeFind(); scroller.focus({ preventScroll: true }); }
  });

  // ---------- events ----------
  let scrollRaf = 0;
  scroller.addEventListener('scroll', () => {
    S.top = scroller.scrollTop;
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; trackPage(); if (!float.hidden || S.sel) updateFloat(); });
  }, { passive: true });

  pageInput.addEventListener('change', () => { const n = Math.round(Number(pageInput.value)); if (n >= 1) goTo(n); syncBar(); });
  pageInput.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') pageInput.blur(); });
  zoomLabel.addEventListener('click', () => { S.fit = S.fit === 'width' ? 'page' : 'width'; refit(); syncBar(); });

  scroller.addEventListener('pointerdown', ev => {
    S.lastType = ev.pointerType || 'mouse';
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    S.down = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
    hideFloat();
  }, true);

  const onDocUp = ev => {
    const d = S.down; if (!d) return;
    S.down = null;
    if (S.destroyed || !el.isConnected) return;
    if (ev.type === 'pointerup' && ev.pointerId === d.id && ['select', 'highlight', 'underline'].includes(S.tool) && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 5) {
      const sel = window.getSelection();
      const p = pageOfEl(ev.target);
      if (p && (!sel || sel.isCollapsed) && !(ev.target.closest && ev.target.closest('.pv-pop'))) {
        const pt = unitsAt(p, ev), pin = noteHit(p, pt);
        const hit = pin || topHit(S.annots, p.n, pt, p.w, p.h, 6 / S.scale);
        if (pin) { S.sel = hit.id; for (const q of S.pages) if (q.built) paintMarks(q); openNote(hit, false); return; }
        if (S.tool === 'select') {
          const prev = S.sel;
          S.sel = hit ? hit.id : '';
          if (prev !== S.sel) { for (const q of S.pages) if (q.built) paintMarks(q); }
        }
      } else if (!p && S.tool === 'select') S.sel = '';
    }
    for (const p of S.pages) if (p.text) p.text.classList.remove('selecting');
    setTimeout(updateFloat, 0);
  };
  document.addEventListener('pointerup', onDocUp, true);
  document.addEventListener('pointercancel', onDocUp, true);

  let selT = 0;
  const onSelChange = () => { clearTimeout(selT); selT = setTimeout(updateFloat, 70); };
  document.addEventListener('selectionchange', onSelChange);

  const onKey = e => {
    if (S.destroyed) return;
    if (!el.isConnected) { if (S.wasConnected) destroy(); return; }
    S.wasConnected = true;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (el.offsetParent !== null && !e.altKey) {
      if (mod && k === 'f' && !e.shiftKey) { e.preventDefault(); openFind(); return; }
      if (e.key === 'F3' && !findBar.hidden) { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); return; }
    }
    if (isTyping(e.target) || e.altKey) return;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod && el.matches(':hover') && ['=', '+', '-', '0'].includes(e.key)) {
      e.preventDefault();
      if (e.key === '0') { S.fit = 'width'; refit(); syncBar(); } else zoomStep(e.key === '-' ? -1 : 1);
      return;
    }
    if (mod) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) { e.preventDefault(); delMark(S.sel); return; }
    if (e.key === 'Escape') {
      if (S.note) closeNote(false);
      else if (!findBar.hidden) closeFind();
      else if (S.sel) { S.sel = ''; for (const p of S.pages) paintMarks(p); updateFloat(); }
      else if (S.tool !== 'select') setTool('select');
      else if (S.full) setFull(false);
      return;
    }
    const map = { v: 'select', h: 'highlight', u: 'underline', p: 'pen', e: 'eraser', n: 'note', r: 'rect', o: 'ellipse' };
    if (map[k] && el.matches(':hover, :focus-within')) setTool(map[k]);
  };
  document.addEventListener('keydown', onKey);

  scroller.addEventListener('wheel', ev => {
    if (!(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    const dy = clamp(ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY, -100, 100);
    S.wheelAcc = (S.wheelAcc || 1) * Math.exp(-dy * 0.0015);
    S.wheelAt = [ev.clientX, ev.clientY];
    if (S.wheelRaf) return;
    S.wheelRaf = requestAnimationFrame(() => { S.wheelRaf = 0; const f = S.wheelAcc; S.wheelAcc = 1; setScale(S.scale * f, S.wheelAt[0], S.wheelAt[1]); });
  }, { passive: false });

  // Two-finger pinch. One finger keeps scrolling (or drawing, with a tool on).
  const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  scroller.addEventListener('touchstart', ev => {
    if (ev.touches.length !== 2) return;
    ev.preventDefault();
    finishInk(true); closeNote(true); hideFloat();
    const [a, b] = ev.touches;
    S.pinch = { d: dist(a, b) || 1, s: S.scale };
  }, { passive: false });
  scroller.addEventListener('touchmove', ev => {
    if (!S.pinch || ev.touches.length !== 2) return;
    ev.preventDefault();
    const [a, b] = ev.touches;
    setScale(S.pinch.s * dist(a, b) / S.pinch.d, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
  }, { passive: false });
  const endPinch = ev => { if (S.pinch && ev.touches.length < 2) { S.pinch = null; updateFloat(); } };
  scroller.addEventListener('touchend', endPinch); scroller.addEventListener('touchcancel', endPinch);

  // ---------- observers ----------
  const io = new IntersectionObserver(entries => {
    for (const e of entries) { const p = S.pages[Number(e.target.dataset.n) - 1]; if (!p) continue; if (e.isIntersecting) build(p); else unbuild(p); }
  }, { root: scroller, rootMargin: '150% 0px' });

  const ro = new ResizeObserver(() => {
    if (S.destroyed || !S.ready) return;
    if (scroller.clientWidth < 80) return;
    if (!S.laid) { S.laid = true; if (S.fit) S.scale = fitScale(S.fit); layout(); restoreScroll(); syncBar(); scheduleSharpen(); return; }
    refit();
  });

  function restoreScroll() { if (S.top > 0) scroller.scrollTop = S.top; else if (S.cur > 1) goTo(S.cur); }

  // ---------- start ----------
  (async () => {
    try {
      const pages = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        pages.push({ n: i, page, vp, w: vp.width, h: vp.height, el: null });
      }
      if (S.destroyed) return;
      S.pages = pages;
      const frag = document.createDocumentFragment();
      for (const p of pages) {
        p.el = h('div', { class: 'pv-page', 'data-n': p.n });
        io.observe(p.el);
        frag.append(p.el);
      }
      pagesBox.replaceChildren(frag);
      S.ready = true;
      S.laid = false;
      if (scroller.clientWidth >= 80) { S.laid = true; if (S.fit) S.scale = fitScale(S.fit); layout(); restoreScroll(); scheduleSharpen(); }
      else { layout(); }
      ro.observe(scroller);
      syncBar();
    } catch (e) {
      pagesBox.replaceChildren(h('p', { class: 'err' }, 'The pages did not open: ' + (e.message || e)));
    }
  })();
  syncBar();

  function destroy() {
    if (S.destroyed) return;
    S.destroyed = true;
    closeNote(false); finishInk(true);
    io.disconnect(); ro.disconnect();
    document.removeEventListener('pointerup', onDocUp, true);
    document.removeEventListener('pointercancel', onDocUp, true);
    document.removeEventListener('selectionchange', onSelChange);
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('pv-lock');
    for (const p of S.pages) if (p.task) { try { p.task.cancel(); } catch (e) { /* done */ } }
    el.remove();
  }

  return {
    el, destroy,
    // After the reader page rebuilds around this element, bring back the scroll position.
    attached() { requestAnimationFrame(() => { if (S.destroyed) return; if (scroller.clientWidth >= 80 && S.ready) { S.laid = true; refit(); } scroller.scrollTop = S.top; updateFloat(); }); },
    annots: () => S.annots
  };
}
