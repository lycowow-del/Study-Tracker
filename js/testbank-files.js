// Read a test file on this device. The PDF and DOCX loaders are the same ones the note reader
// uses. Nothing leaves the browser, and no Gemini call happens in this build.
import { checkFile } from './doc-text.js';

// A PDF puts one item per text run. Group the runs by their vertical position to rebuild lines.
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

async function readPdf(buffer) {
  const pdfjs = await import('../vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  // PDF.js takes ownership of the buffer it is given, so hand it a copy.
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pages.push({ page: i, lines: linesFromItems(content.items) });
    page.cleanup();
  }
  return pages;
}

async function readDocx(buffer) {
  const mammoth = await loadMammoth();
  const out = await mammoth.convertToHtml({ arrayBuffer: buffer.slice(0) });
  const box = document.createElement('div');
  box.innerHTML = String(out && out.value || '');
  box.querySelectorAll('script,style,iframe,object,embed,img,link,meta').forEach(n => n.remove());
  const lines = [];
  for (const el of box.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li')) {
    const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) lines.push(/^H[1-6]$/.test(el.tagName) ? '' : text);
  }
  return [{ page: 0, lines }];
}

// Returns the plain text, the page count and the bytes, so accept can store the source file.
export async function readTestFile(file) {
  const check = checkFile(file && file.name, file && file.size);
  if (!check.ok) throw new Error(check.msg);
  const buffer = await file.arrayBuffer();
  const pages = check.kind === 'pdf' ? await readPdf(buffer) : await readDocx(buffer);
  const text = pages.map(p => (p.lines || []).join('\n')).join('\n\n').trim();
  if (!text) throw new Error('No text was found in this file. It looks scanned or image-only. Reading images is not supported yet.');
  return { kind: check.kind, text, pages: pages.length, data: buffer };
}
