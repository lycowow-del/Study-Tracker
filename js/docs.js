// Note documents kept on this device. The file bytes live in the `docs` store only:
// they are not in the JSON backup, the ZIP, the repo or GitHub.
import * as db from './db.js';
import { checkFile, fmtSize, refsText } from './doc-text.js';

const STORE = 'docs';
export const liveDocs = async () => (await db.all(STORE)).filter(d => d && !d.removedAt);
export const docsOfTopic = async topicId => (await liveDocs()).filter(d => d.topicId === topicId);
export const getDoc = id => db.get(STORE, id);

export async function addDocument({ file, topicId, track = 'integ', subject = '', refs = [] }) {
  const check = checkFile(file && file.name, file && file.size);
  if (!check.ok) throw new Error(check.msg);
  return saveDocBytes({ name: file.name, kind: check.kind, size: file.size, data: await file.arrayBuffer(), topicId, track, subject, refs });
}

// Store bytes that came from a topic link, so the document opens offline next time.
export async function saveDocBytes({ name, kind, size, data, topicId, track = 'integ', subject = '', refs = [] }) {
  const doc = {
    id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    topicId, track, subject, name: String(name), kind,
    size: Number(size) || 0, addedAt: new Date().toISOString(),
    refs: (Array.isArray(refs) ? refs : []).filter(r => r && (r.page || r.label)),
    data
  };
  await db.put(STORE, doc);
  return doc;
}

export const saveRefs = (doc, refs) => db.put(STORE, { ...doc, refs: (Array.isArray(refs) ? refs : []).filter(r => r && (r.page || r.label)) });
export const removeDoc = id => db.del(STORE, id);

export async function docsUsage() {
  const list = await db.all(STORE);
  const bytes = list.reduce((a, d) => a + (Number(d && d.size) || 0), 0);
  let free = null;
  try { const est = await navigator.storage.estimate(); free = Number.isFinite(est.quota) ? est.quota - (est.usage || 0) : null; } catch (e) { /* not supported */ }
  return { count: list.length, bytes, text: fmtSize(bytes), free };
}

export async function clearDocs() {
  const list = await db.all(STORE);
  for (const d of list) await db.del(STORE, d.id);
}

// "FAR · p. 12 · Receivables" for a document row.
export const docLine = doc => [doc.name, refsText(doc.refs)].filter(Boolean).join(' · ');

// The notes link you already saved on a topic row: Topics page or the INTEG tracker.
export const topicLink = async nodeId => String(((await db.get('progress', nodeId)) || {}).link || '').trim();

// The file name at the end of a saved path or address, so the reader can say what it expects.
export function linkFileName(link) {
  const s = String(link || '').trim().replace(/^["']+|["']+$/g, '').split(/[?#]/)[0];
  if (!s) return '';
  const part = s.split(/[\\/]/).filter(Boolean).pop() || '';
  try { return decodeURIComponent(part); } catch (e) { return part; }
}
