// In-app reader for a note document (PDF or DOCX) with the optional Gemini compare.
// Opening a document never sends anything. Only the Compare button sends, and only the
// passages the user ticked plus their own recall answer.
import * as db from './db.js';
import { h, toast } from './ui.js';
import { addDocument, docsOfTopic, getDoc, linkFileName, removeDoc, saveDocBytes, saveRefs, topicLink } from './docs.js';
import { passagesFromPages, selectPassages, limitPassages, buildComparePrompt, wordCount, parseCompare, refsText, fmtSize } from './doc-text.js';
import { aiCfg, KEY_SETTING, compareWithGemini, todayISO } from './gemini.js';
import { COLORS, TOOLS, colorHex, normRect, pxRect, normPoint, pxPoint, simplifyPath, cornerBox, newId, addMark, dropMark, marksOfPage, pageMarkCount, mergeRects } from './annots.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

const hashQuery = () => new URLSearchParams((String(location.hash).split('?')[1] || ''));

// PDFs put one item per text run. Group the runs by their vertical position to rebuild lines.
function linesFromItems(items) {
  const rows = new Map();
  for (const it of items || []) {
    const s = String((it && it.str) || '');
    if (!s.trim() || !it.transform) continue;
    const y = Math.round(it.transform[5] * 10) / 10, x = it.transform[4];
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y).push({ x, s });
  }
  return [...rows.entries()].sort((a, b) => b[0] - a[0])
    .map(([, arr]) => arr.sort((a, b) => a.x - b.x).map(o => o.s).join(' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

async function loadMammoth() {
  if (window.mammoth) return window.mammoth;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'vendor/mammoth.browser.min.js';
    s.onload = res;
    s.onerror = () => rej(new Error('The DOCX reader did not load. Check your connection, then reload.'));
    document.head.append(s);
  });
  if (!window.mammoth) throw new Error('The DOCX reader did not load.');
  return window.mammoth;
}

// The Word file as it reads: tables, headings, bold and lists, with no scripts or links.
function cleanHtml(html) {
  const box = document.createElement('div');
  box.innerHTML = String(html || '');
  box.querySelectorAll('script,style,iframe,object,embed,img,link,meta').forEach(n => n.remove());
  for (const n of box.querySelectorAll('*')) {
    for (const a of [...n.attributes]) {
      const k = a.name.toLowerCase();
      if (k.startsWith('on') || ['src', 'href', 'id', 'name', 'class', 'style'].includes(k)) n.removeAttribute(a.name);
    }
  }
  box.className = 'doc-sheet';
  return box;
}

// DOCX becomes blocks with their last heading, so a passage keeps its section name.
function docxBlocks(container) {
  const out = [];
  let label = '';
  for (const el of container.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li')) {
    const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (/^H[1-6]$/.test(el.tagName)) { label = text; continue; }
    out.push({ label, text });
  }
  return out;
}

export async function readerPage(root) {
  const q = hashQuery();
  const wantTopic = q.get('topic') || '';
  let docId = q.get('doc') || '';
  const S = { doc: null, topic: null, passages: [], pages: null, blocks: null, pdf: null, pdfjs: null, html: null, view: 'text', page: 1, picked: new Set(), answer: null, recallId: '', confirm: false, busy: false, compare: null, msg: '', ctrl: null, annots: [], tool: 'select', color: 'yellow', sel: '' };

  // A redraw must not move the page under the reader: keep the scroll position where it was.
  // The page scrolls inside #main, so a redraw must put its scrollTop back, not the window's.
  const draw = () => {
    const y = root.scrollTop || 0;
    root.replaceChildren(...build());
    const back = () => { if (Math.abs(root.scrollTop - y) > 1) root.scrollTop = y; };
    back();
    if (S.view === 'pages' && S.pdf) paintPage().then(back);
  };
  const fail = text => { root.replaceChildren(h('section', { class: 'panel' }, h('h1', {}, 'Notes reader'), h('p', { class: 'err' }, text),
    h('a', { class: 'btnlink', href: topicBack() }, 'Back to the INTEG tracker'))); };
  const isInteg = () => !!(S.topic && S.topic.track === 'integ');
  const topicBack = () => isInteg()
    ? `#/integ?tab=tracker${S.topic ? '&subj=' + encodeURIComponent(S.topic.subject) : ''}`
    : '#/syllabus';

  async function loadAnswer(topicId) {
    if (!topicId) return;
    const draft = await db.get('recalls', 'draft:' + topicId);
    if (draft && String(draft.response || '').trim()) { S.answer = draft.response; S.recallId = draft.id; return; }
    const done = (await db.all('recalls')).filter(r => r.topicId === topicId && r.status === 'completed' && String(r.response || '').trim())
      .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)));
    if (done.length) { S.answer = done[0].response; S.recallId = done[0].id; }
  }

  async function extract(doc) {
    S.passages = []; S.pages = null; S.blocks = null; S.pdf = null; S.html = null;
    S.view = doc.kind === 'pdf' ? 'pages' : 'doc';
    if (doc.kind === 'pdf') {
      const pdfjs = await import('../vendor/pdf.min.mjs');
      S.pdfjs = pdfjs;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
      // PDF.js takes ownership of the buffer it is given, so hand it a copy. The stored copy stays usable.
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(doc.data.slice(0)) }).promise;
      const pages = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        pages.push({ page: i, lines: linesFromItems(content.items), items: content.items });
        page.cleanup();
      }
      S.pdf = pdf; S.pages = pages;
      S.passages = passagesFromPages(pages);
    } else {
      const mammoth = await loadMammoth();
      const out = await mammoth.convertToHtml({ arrayBuffer: doc.data.slice(0) });
      const doc2 = cleanHtml(out.value);
      S.html = doc2;
      S.blocks = docxBlocks(doc2);
      S.passages = S.blocks.map((b, i) => ({ id: 'b' + i, page: 0, label: b.label, text: b.text }))
        .filter(p => p.text.length >= 25);
    }
    if (!S.passages.length) S.msg = 'No text was found in this file. It looks scanned or image-only. Reading images is not supported yet.';
  }

  // Every change of a mark is kept in the document record. Writes are grouped, not per pixel.
  let saveT = null;
  const saveAnnots = () => {
    if (!S.doc) return;
    S.doc = { ...S.doc, annots: S.annots };
    clearTimeout(saveT);
    saveT = setTimeout(async () => {
      try { await db.put('docs', { ...S.doc, annots: S.annots }); }
      catch (e) { toast('Could not save the marks: ' + (e.message || e), 'err'); }
    }, 350);
  };

  // Marks redraw on their own layer, so adding one never rebuilds the page or moves the scroll.
  const renderMarks = () => {
    const wrap = root.querySelector('.doc-page');
    if (!wrap) return;
    const svg = wrap.querySelector('.doc-annots');
    if (!svg) return;
    const box = { w: wrap.clientWidth, h: wrap.clientHeight };
    svg.replaceChildren(...marksOfPage(S.annots, S.page).map(m => markEl(m, box, S.sel === m.id)));
    const hint = root.querySelector('.doc-tools p');
    if (hint) hint.textContent = toolHint();
  };
  const pushMark = mark => { S.annots = addMark(S.annots, mark); saveAnnots(); renderMarks(); };
  const undoMark = () => {
    const mine = marksOfPage(S.annots, S.page);
    if (!mine.length) { toast('No marks on this page yet.', 'err'); return; }
    S.annots = dropMark(S.annots, mine[mine.length - 1].id); S.sel = ''; saveAnnots(); renderMarks();
  };
  const delMark = () => {
    if (!S.sel) return;
    S.annots = dropMark(S.annots, S.sel); S.sel = ''; saveAnnots(); draw();
  };

  // Text spans over the page pixels: the page's own text, so a selection follows the words.
  const textSpans = (items, view) => {
    const out = [];
    for (const it of items || []) {
      const s = String((it && it.str) || '');
      if (!s.trim() || !it.transform || !S.pdfjs) continue;
      const tx = S.pdfjs.Util.transform(view.transform, it.transform);
      const size = Math.hypot(tx[2], tx[3]);
      if (!Number.isFinite(size) || size < 1) continue;
      const angle = Math.atan2(tx[1], tx[0]);
      const el = h('span', {}, s);
      el.style.left = tx[4].toFixed(2) + 'px';
      el.style.top = (tx[5] - size).toFixed(2) + 'px';
      el.style.fontSize = size.toFixed(2) + 'px';
      el.style.transform = 'rotate(' + angle.toFixed(4) + 'rad)';
      out.push(el);
    }
    return out;
  };

  function markEl(m, box, active) {
    const g = svgEl('g', { class: 'doc-mark' + (active ? ' sel' : ''), 'data-id': m.id });
    const hex = colorHex(m.color);
    if (m.type === 'highlight' || m.type === 'underline') {
      for (const r of m.rects || []) {
        const p = pxRect(r, box);
        if (m.type === 'highlight') g.append(svgEl('rect', { x: p.x, y: p.y, width: p.w, height: p.h, fill: hex, 'fill-opacity': '0.38', style: 'mix-blend-mode:multiply' }));
        // Underline: a thin line just under the words, not across the middle of the line box.
        else g.append(svgEl('rect', { x: p.x, y: p.y + p.h * 0.9, width: p.w, height: Math.max(2, p.h * 0.09), fill: hex }));
      }
    } else if (m.type === 'pen') {
      const pts = (m.path || []).map(p => { const q = pxPoint(p, box); return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' ');
      if (pts) g.append(svgEl('polyline', { points: pts, fill: 'none', stroke: hex, 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    } else if (m.type === 'rect' || m.type === 'ellipse') {
      const r = (m.rects || [])[0];
      if (r) {
        const p = pxRect(r, box);
        if (m.type === 'rect') g.append(svgEl('rect', { x: p.x, y: p.y, width: p.w, height: p.h, fill: 'none', stroke: hex, 'stroke-width': 2 }));
        else g.append(svgEl('ellipse', { cx: p.x + p.w / 2, cy: p.y + p.h / 2, rx: Math.max(2, p.w / 2), ry: Math.max(2, p.h / 2), fill: 'none', stroke: hex, 'stroke-width': 2 }));
      }
    } else if (m.type === 'note') {
      const r = (m.rects || [])[0];
      if (r) {
        const p = pxRect(r, box);
        g.append(svgEl('circle', { cx: p.x + 10, cy: p.y + 10, r: 10, fill: hex, stroke: '#b7791f', 'stroke-width': 1.2 }));
        g.append(svgEl('circle', { cx: p.x + 10, cy: p.y + 10, r: 4, fill: '#7a4b00' }));
        const t = svgEl('title', {}); t.textContent = m.note || 'Note'; g.append(t);
      }
    }
    return g;
  }

  // Rects of the current text selection, measured inside the page box.
  const selectionRects = wrap => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return [];
    const range = sel.getRangeAt(0);
    if (!wrap.contains(range.commonAncestorContainer)) return [];
    const b = wrap.getBoundingClientRect();
    const rects = [...range.getClientRects()]
      .map(r => ({ x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height }))
      .filter(r => r.w > 1 && r.h > 1);
    return mergeRects(rects);
  };

  const bindPage = (wrap, box, svg, layer) => {
    const at = ev => { const b = wrap.getBoundingClientRect(); return { x: ev.clientX - b.left, y: ev.clientY - b.top }; };

    // Select: press a mark to select it. Every other tool leaves the text selectable.
    svg.addEventListener('pointerdown', ev => {
      if (S.tool !== 'select') return;
      const g = ev.target.closest ? ev.target.closest('.doc-mark') : null;
      if (g) { S.sel = g.getAttribute('data-id'); ev.preventDefault(); draw(); }
    });

    if (S.tool === 'eraser') {
      svg.addEventListener('pointerdown', ev => {
        const g = ev.target.closest ? ev.target.closest('.doc-mark') : null;
        if (!g) return;
        ev.preventDefault(); ev.stopPropagation();
        S.annots = dropMark(S.annots, g.getAttribute('data-id'));
        S.sel = ''; saveAnnots(); renderMarks();
      });
      return;
    }

    if (S.tool === 'note') {
      svg.style.pointerEvents = 'auto';
      svg.style.cursor = 'copy';
      svg.addEventListener('pointerdown', ev => {
        ev.preventDefault();
        const p = at(ev);
        const text = prompt('Note for this page:', '');
        if (!text || !text.trim()) return;
        const r = normRect({ x: p.x - 10, y: p.y - 10, w: 1, h: 1 }, box);
        if (r) pushMark({ id: newId(), page: S.page, type: 'note', color: S.color, rects: [r], note: text.trim(), at: new Date().toISOString() });
      });
      return;
    }

    if (!['pen', 'rect', 'ellipse'].includes(S.tool)) return;
    svg.style.pointerEvents = 'auto';
    svg.style.cursor = 'crosshair';
    svg.style.touchAction = 'none';
    let start = null, pts = [], preview = null;
    const show = () => {
      if (preview) { preview.remove(); preview = null; }
      const hex = colorHex(S.color);
      if (S.tool === 'pen') {
        preview = svgEl('polyline', { points: pts.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' '), fill: 'none', stroke: hex, 'stroke-width': 2.2, 'stroke-linecap': 'round' });
      } else {
        const b = cornerBox(pts[0] || start, pts[pts.length - 1] || start);
        preview = S.tool === 'rect'
          ? svgEl('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: 'none', stroke: hex, 'stroke-width': 2 })
          : svgEl('ellipse', { cx: b.x + b.w / 2, cy: b.y + b.h / 2, rx: b.w / 2, ry: b.h / 2, fill: 'none', stroke: hex, 'stroke-width': 2 });
      }
      svg.append(preview);
    };
    svg.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      start = at(ev); pts = [start];
      try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* older browsers */ }
      show();
    });
    svg.addEventListener('pointermove', ev => {
      if (!start) return;
      const p = at(ev); pts.push(p); show();
    });
    const finish = () => {
      if (!start) return;
      const end = pts[pts.length - 1] || start;
      const hexColor = S.color;
      if (S.tool === 'pen') {
        const path = simplifyPath(pts).map(p => normPoint(p, box)).filter(Boolean);
        if (path.length > 1) pushMark({ id: newId(), page: S.page, type: 'pen', color: hexColor, path, at: new Date().toISOString() });
      } else {
        const b = cornerBox(start, end);
        if (b.w > 4 && b.h > 4) {
          const r = normRect(b, box);
          if (r) pushMark({ id: newId(), page: S.page, type: S.tool, color: hexColor, rects: [r], at: new Date().toISOString() });
        }
      }
      start = null; pts = [];
      if (preview) { preview.remove(); preview = null; }
    };
    svg.addEventListener('pointerup', finish);
    svg.addEventListener('pointercancel', finish);
    void layer;
  };

  // Highlight and underline: after a text selection, keep one bar per line of the range.
  root.onpointerup = () => {
    if (!['highlight', 'underline'].includes(S.tool) || S.view !== 'pages') return;
    const wrap = root.querySelector('.doc-page');
    if (!wrap) return;
    const rects = selectionRects(wrap);
    const sel = window.getSelection();
    if (!rects.length) return;
    const b = wrap.getBoundingClientRect();
    const box = { w: b.width, h: b.height };
    const stored = rects.map(r => normRect(r, box)).filter(Boolean);
    if (sel) sel.removeAllRanges();
    if (!stored.length) return;
    pushMark({ id: newId(), page: S.page, type: S.tool, color: S.color, rects: stored, at: new Date().toISOString() });
  };

  const paintPage = async () => {
    const host = root.querySelector('.doc-page-box');
    if (!host || !S.pdf) return;
    try {
      const page = await S.pdf.getPage(S.page);
      const base = page.getViewport({ scale: 1 });
      const width = Math.min(Math.max(host.clientWidth || 720, 320), 900);
      const view = page.getViewport({ scale: width / base.width });
      const box = { w: Math.floor(view.width), h: Math.floor(view.height) };
      const canvas = document.createElement('canvas');
      canvas.width = box.w; canvas.height = box.h;
      canvas.className = 'doc-canvas';
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: view }).promise;
      const wrap = h('div', { class: 'doc-page tool-' + S.tool, style: `width:${box.w}px;height:${box.h}px` });
      wrap.append(canvas);
      const entry = (S.pages || []).find(p => p.page === S.page);
      const layer = h('div', { class: 'doc-textlayer' });
      if (entry && entry.items) layer.append(...textSpans(entry.items, view));
      layer.style.pointerEvents = ['select', 'highlight', 'underline'].includes(S.tool) ? 'auto' : 'none';
      wrap.append(layer);
      const svg = svgEl('svg', { class: 'doc-annots', viewBox: `0 0 ${box.w} ${box.h}`, width: box.w, height: box.h });
      for (const m of marksOfPage(S.annots, S.page)) svg.append(markEl(m, box, S.sel === m.id));
      wrap.append(svg);
      bindPage(wrap, box, svg, layer);
      host.replaceChildren(wrap);
    } catch (e) { host.replaceChildren(h('p', { class: 'err' }, 'This page did not render: ' + (e.message || e))); }
  };

  const addFile = async file => {
    if (!file || !S.topic) return;
    try {
      const doc = await addDocument({ file, topicId: S.topic.id, track: 'integ', subject: S.topic.subject });
      toast('Document added: ' + doc.name);
      docId = doc.id;
      S.doc = doc; S.msg = '';
      await extract(doc);
      draw();
    } catch (e) { toast(e.message || String(e), 'err'); }
  };

  const addRef = async () => {
    if (!S.doc) return;
    const page = prompt('Page number (leave empty for a heading only):', '');
    if (page === null) return;
    const label = prompt('What is there? For example: Receivables', '') || '';
    const n = Number(page);
    if (!label.trim() && !(Number.isFinite(n) && n > 0)) { toast('Add a page number or a label.', 'err'); return; }
    try {
      await saveRefs(S.doc, [...(S.doc.refs || []), { page: Number.isFinite(n) && n > 0 ? n : null, label: label.trim() }]);
      S.doc = await getDoc(S.doc.id);
      toast('Reference saved');
      draw();
    } catch (e) { toast(e.message || String(e), 'err'); }
  };

  const runCompare = async () => {
    const picked = limitPassages(selectPassages(S.passages, [...S.picked]));
    if (!picked.kept.length) { toast('Tick the passages you want to compare.', 'err'); return; }
    if (!S.answer) { toast('Write and submit a recall answer first.', 'err'); return; }
    const stored = aiCfg(await db.get('settings', KEY_SETTING));
    if (!stored.apiKey) { toast('Add your Gemini key in Settings first.', 'err'); return; }
    S.busy = true; S.confirm = false; S.ctrl = new AbortController(); draw();
    try {
      const text = await compareWithGemini({
        key: stored.apiKey, model: stored.model, signal: S.ctrl.signal,
        prompt: buildComparePrompt({ subject: S.topic ? S.topic.subject : '', topic: S.topic ? S.topic.name : '', answer: S.answer, passages: picked.kept })
      });
      const result = parseCompare(text);
      const saved = { at: new Date().toISOString(), model: stored.model, result, passages: picked.kept.map(p => p.id), words: picked.words };
      S.compare = saved;
      if (S.recallId) {
        const rec = await db.get('recalls', S.recallId);
        if (rec) await db.put('recalls', { ...rec, compare: saved });
      }
      if (S.doc) {
        await db.put('docs', { ...S.doc, compare: saved });
        S.doc = await getDoc(S.doc.id);
      }
      const today = todayISO();
      const calls = stored.calls.date === today ? { date: today, count: stored.calls.count + 1 } : { date: today, count: 1 };
      await db.put('settings', { key: KEY_SETTING, apiKey: stored.apiKey, model: stored.model, calls });
      toast('Compare finished');
    } catch (e) {
      toast(e.message || String(e), 'err');
    } finally { S.busy = false; S.ctrl = null; draw(); }
  };

  const toolHint = () => ({
    select: 'Press a mark to select it. Drag over the words to select text.',
    highlight: 'Drag over the words. A bar stays on each line of your selection.',
    underline: 'Drag over the words. A line is drawn under each line.',
    note: 'Press the page. Type the note. A pin marks the spot.',
    eraser: 'Press a mark to remove it. This works for every kind of mark.',
    pen: 'Draw with one finger or the mouse.',
    rect: 'Drag to draw a box.',
    ellipse: 'Drag to draw a circle or oval. Use it to encircle a part.'
  }[S.tool] || '') + (pageMarkCount(S.annots, S.page) ? ` · ${pageMarkCount(S.annots, S.page)} mark(s) on this page` : '');

  // ---------- render ----------
  function build() {
    const topic = S.topic;
    const head = h('section', { class: 'panel doc-head' },
      h('div', { class: 'hrow1', style: 'justify-content:space-between;gap:8px' },
        h('h1', { style: 'margin:0;font-size:22px' }, S.doc ? S.doc.name : 'Notes reader'),
        h('a', { class: 'btnlink', href: topicBack() }, isInteg() ? '← Tracker' : '← Topics')),
      h('p', { class: 'mut', style: 'margin:4px 0 0' },
        [topic ? `${topic.subject} · ${topic.name}` : '', S.doc ? fmtSize(S.doc.size) : '', S.doc && S.doc.addedAt ? 'added ' + S.doc.addedAt.slice(0, 10) : ''].filter(Boolean).join(' · ')),
      S.doc && (S.doc.refs || []).length ? h('p', { style: 'margin:4px 0 0' }, 'Reference: ' + refsText(S.doc.refs)) : null,
      h('div', { class: 'tool', style: 'margin:8px 0 0' },
        S.doc && S.doc.id ? h('button', { onclick: addRef }, '+ Reference') : null,
        S.doc ? h('button', { onclick: () => document.getElementById('doc-file').click() }, 'Replace with another file') : null,
        S.doc && S.doc.id ? h('button', { class: 'danger', onclick: async () => {
          if (!confirm(`Remove "${S.doc.name}" from this device? The original file on your computer is not touched.`)) return;
          await removeDoc(S.doc.id); toast('Document removed'); location.hash = topicBack().slice(1);
        } }, 'Remove document') : null));

    if (!S.doc) {
      return [head, h('section', { class: 'panel' }, h('h2', {}, 'Choose a document'),
        S.linkMsg ? h('p', { class: 'mut' }, S.linkMsg) : null,
        (S.docs || []).length ? h('div', {}, ...S.docs.map(d => h('div', { class: 'tool' },
          h('a', { class: 'btnlink', href: '#/reader?doc=' + encodeURIComponent(d.id) }, d.name),
          h('span', { class: 'mut' }, [refsText(d.refs), fmtSize(d.size)].filter(Boolean).join(' · '))))) : null,
        h('p', { class: 'mut' }, 'The file is copied into this app on this device, so it opens offline later. PDF and DOCX only, up to 25 MB.'),
        h('button', { class: 'btn-primary', onclick: () => document.getElementById('doc-file').click() }, 'Choose a file'),
        fileInput())];
    }

    const out = [head];
    if ((S.docs || []).length > 1) out.push(h('div', { class: 'tool' }, h('span', { class: 'mut' }, 'Documents:'),
      ...S.docs.map(d => h('a', { class: 'btnlink' + (S.doc && d.id === S.doc.id ? ' on' : ''), href: '#/reader?doc=' + encodeURIComponent(d.id) }, d.name))));
    if (S.msg) out.push(h('section', { class: 'panel' }, h('p', { class: 'err' }, S.msg)));

    if (S.pdf || S.html) {
      out.push(h('div', { class: 'tool' },
        S.html ? h('button', { class: S.view === 'doc' ? 'chip2 on' : 'chip2', onclick: () => { S.view = 'doc'; draw(); } }, 'Document') : null,
        S.pdf ? h('button', { class: S.view === 'pages' ? 'chip2 on' : 'chip2', onclick: () => { S.view = 'pages'; draw(); } }, 'Page view') : null,
        h('button', { class: S.view === 'text' ? 'chip2 on' : 'chip2', onclick: () => { S.view = 'text'; draw(); } }, 'Text passages'),
        S.view === 'pages' ? h('span', { class: 'mut' }, 'Page ' + S.page + ' of ' + (S.pages || []).length) : null,
        S.view === 'pages' ? h('button', { onclick: () => { S.page = Math.max(1, S.page - 1); draw(); } }, '←') : null,
        S.view === 'pages' ? h('button', { onclick: () => { S.page = Math.min((S.pages || []).length, S.page + 1); draw(); } }, '→') : null));
    }

    if (S.view === 'doc' && S.html) out.push(h('section', { class: 'panel doc-panel' }, S.html));
    else if (S.view === 'pages' && S.pdf) out.push(
      h('section', { class: 'panel doc-tools' },
        h('div', { class: 'tool' },
          ...TOOLS.map(([id, label]) => h('button', { class: 'chip2' + (S.tool === id ? ' on' : ''), onclick: () => { S.tool = id; S.sel = ''; draw(); } }, label)),
          h('span', { style: 'flex:1' }),
          ...COLORS.map(c => h('button', { class: 'swatch' + (S.color === c.id ? ' on' : ''), title: c.id, 'aria-label': 'Colour ' + c.id, style: 'background:' + c.hex, onclick: () => { S.color = c.id; draw(); } })),
          h('button', { onclick: undoMark }, 'Undo'),
          S.sel ? h('button', { class: 'danger', onclick: delMark }, 'Delete') : null),
        h('p', { class: 'mut', style: 'margin:4px 0 0;font-size:12px' }, toolHint())),
      h('section', { class: 'panel' }, h('div', { class: 'doc-page-box' })));
    else out.push(h('section', { class: 'panel' }, h('h2', {}, S.blocks ? 'Text' : 'Text passages'),
      h('p', { class: 'mut', style: 'margin:0 0 8px;font-size:12.5px' }, 'Tick the passages you want the compare to check. Nothing is sent until you press Compare.'),
      ...S.passages.map(p => {
        const box = h('input', { type: 'checkbox', checked: S.picked.has(p.id), 'aria-label': 'Passage ' + (p.page ? 'page ' + p.page : p.label || '') });
        box.addEventListener('change', () => { box.checked ? S.picked.add(p.id) : S.picked.delete(p.id); draw(); });
        return h('label', { class: 'doc-pass' }, box, h('span', { class: 'doc-pass-meta' }, p.page ? 'p. ' + p.page : (p.label || '§')), h('span', {}, p.text));
      })));

    const picked = limitPassages(selectPassages(S.passages, [...S.picked]));
    const stored = S.storedCfg || { apiKey: '' };
    out.push(h('section', { class: 'panel' },
      h('h2', {}, 'Compare with notes'),
      !S.answer ? h('p', { class: 'mut' }, 'Write and submit a recall answer first. Compare then checks your answer against the passages you tick.',
        ' ', h('a', { class: 'btnlink', href: `#/integ?tab=tracker${topic ? '&subj=' + encodeURIComponent(topic.subject) : ''}${topic ? '&recall=' + encodeURIComponent(topic.id) : ''}` }, 'Start a recall'))
        : h('div', {},
          h('p', { class: 'mut', style: 'margin:0 0 6px' }, `Your recall answer · ${wordCount(S.answer)} words`),
          h('details', {}, h('summary', {}, 'Show my answer'), h('p', { class: 'doc-answer' }, S.answer)),
          h('p', { class: 'mut' }, `${picked.kept.length} passage(s) ticked · ${picked.words} words${picked.dropped.length ? ` · ${picked.dropped.length} passage(s) left out because the limit is reached` : ''}`),
          !stored.apiKey ? h('p', { class: 'err' }, 'No Gemini key yet. Add it in Settings > Documents and AI compare.') : null,
          S.busy ? h('div', { class: 'tool' }, h('span', {}, 'Comparing…'), h('button', { onclick: () => S.ctrl && S.ctrl.abort() }, 'Cancel'))
            : S.confirm ? h('div', { class: 'tool' }, h('span', {}, `Send your answer (${wordCount(S.answer)} words) and ${picked.kept.length} passage(s) to Gemini?`),
              h('button', { class: 'btn-primary', onclick: runCompare }, 'Send'), h('button', { onclick: () => { S.confirm = false; draw(); } }, 'Cancel'))
              : h('button', { class: 'btn-primary', disabled: !picked.kept.length, onclick: () => { S.confirm = true; draw(); } }, 'Compare with Gemini')),
      (S.compare || (S.doc && S.doc.compare)) ? compareCard(S.compare || S.doc.compare) : null));

    out.push(fileInput());
    return out;
  }

  // One hidden picker, used by every "Choose a file" button on this page.
  const fileInput = () => h('input', { id: 'doc-file', type: 'file', accept: '.pdf,.docx', style: 'display:none', onchange: e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) addFile(f);
  } });

  function compareCard(saved) {
    const r = saved.result || { supported: [], missing: [], wrong: [], raw: '' };
    const list = (title, items, cls) => h('div', { class: 'doc-cmp ' + (cls || '') }, h('b', {}, title),
      items.length ? h('ul', {}, ...items.map(x => h('li', {}, x))) : h('div', { class: 'mut' }, 'Nothing here.'));
    return h('div', { class: 'doc-cmp-box' },
      h('p', { class: 'mut', style: 'margin:0 0 6px' }, `Compared ${String(saved.at || '').replace('T', ' ').slice(0, 16)} · ${saved.model || ''}`),
      r.supported.length || r.missing.length || r.wrong.length
        ? h('div', {}, list('You got right', r.supported, 'ok'), list('You missed', r.missing, 'warn'), list('Check again', r.wrong, 'err'))
        : h('pre', { class: 'doc-raw' }, r.raw || 'No result saved.'));
  }

  // ---------- start ----------
  try {
    const topics = await db.all('nodes');
    S.topic = wantTopic ? (topics.find(n => n.id === wantTopic) || null) : null;
    let candidates = wantTopic ? await docsOfTopic(wantTopic) : [];
    S.docs = candidates;
    if (docId) {
      S.doc = await getDoc(docId);
      if (S.doc && !S.topic) S.topic = topics.find(n => n.id === S.doc.topicId) || null;
    } else if (candidates.length === 1) {
      S.doc = await getDoc(candidates[0].id);
    } else if (!wantTopic) {
      fail('Open a topic from Topics or the INTEG tracker, then read its notes.');
      return;
    }
    // The topic row already names its file. The app never fetches from a link or OneDrive:
    // choose the file once from this device and the copy below is used from then on.
    if (S.topic) {
      S.link = await topicLink(S.topic.id);
      S.linkName = S.link ? linkFileName(S.link) : '';
      if (!S.doc && !candidates.length && S.linkName) {
        S.linkMsg = 'Your topic row points to ' + S.linkName + '. Choose that file once from this device. The app then keeps its own copy, so next time it opens here with no upload.';
      }
    }
    if (S.doc && !S.doc.data) { fail('This document has no saved copy. Remove it and add the file again.'); return; }
    S.storedCfg = aiCfg(await db.get('settings', KEY_SETTING));
    S.annots = S.doc && Array.isArray(S.doc.annots) ? S.doc.annots : [];
    S.sel = ''; S.tool = 'select';
    await loadAnswer(S.topic ? S.topic.id : '');
    if (S.doc) await extract(S.doc);
    draw();
  } catch (e) {
    fail('The reader failed: ' + (e.message || e));
  }
}
