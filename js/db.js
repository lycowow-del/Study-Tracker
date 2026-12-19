import { DATA_STORES } from './backup.js';
import { DEFAULT_ANALYTICS } from './analytics.js';
import { DEFAULT_PLAN, normPlanCfg } from './planner.js';
import { catalogNodes, applyBlockCodes, SUBJECTS, DEFAULT_FLAGS, DEFAULT_SCREEN, DEFAULT_TYPES, DEFAULT_ERRCATS, normTool } from './model.js';
import { normBlocks } from './sprint2.js';
const NAME = 'cpale-tracker', VERSION = 11;
// Ordered migrations: each adds structure only and never deletes user data.
// Every store creation goes through mk(), so a fresh profile (which runs 1..VERSION in a single
// upgrade) and an upgrade over an older database both stay safe: creating an existing store throws
// ConstraintError and aborts the whole upgrade, which would leave the app with no database at all.
// Never edit a migration that has already shipped - add a new one instead.
const mk = (db, n, opt = { keyPath: 'id' }) => { if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, opt); };
const MIGRATIONS = { 1: db => {
  mk(db, 'meta', { keyPath: 'key' });
  mk(db, 'settings', { keyPath: 'key' });
  mk(db, 'progress');
  mk(db, 'errorLog', { keyPath: 'id', autoIncrement: true });
},
2: db => { for (const n of ['subjects', 'nodes', 'flags', 'rounds', 'screenings', 'assessments', 'assessmentRows']) mk(db, n); },
3: db => { for (const n of ['rounds', 'screenings']) mk(db, n); },
4: db => { for (const n of ['assessments', 'assessmentRows']) mk(db, n); },
5: db => { for (const n of ['sessions', 'plan']) mk(db, n); },
// Phase 3.5: Integ grade rules, coursework pipeline and weekly classes. Structure only.
6: db => { for (const n of ['integ', 'coursework', 'classes']) mk(db, n); },
// Phase 3.5 Release B: one shared task list for the to-do page, calendar and planner.
7: db => { mk(db, 'tasks'); },
// One index for assessment rows, so a save or purge reads only that assessment's rows.
8: (db, tx) => { const s = tx.objectStore('assessmentRows'); if (!s.indexNames.contains('assessmentId')) s.createIndex('assessmentId', 'assessmentId', { unique: false }); },
// Stage 4.2: local INTEG recall drafts and completed attempts.
9: db => { mk(db, 'recalls'); },
// Stage 4.3: note documents kept on this device. The file bytes live here only, never in a backup.
10: db => { mk(db, 'docs'); },
// Stage 4.7a: testbank. Source test files stay out of the backup, like docs. Questions and quiz
// runs are in it (DATA_STORES). quizRuns is created now so 4.7c needs no second migration.
11: db => { for (const n of ['testfiles', 'questions', 'quizRuns']) mk(db, n); } };
let db;
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const st = (n, m = 'readonly') => db.transaction(n, m).objectStore(n);
export async function init() {
  db = await new Promise((res, rej) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = e => { for (let v = e.oldVersion + 1; v <= e.newVersion; v++) MIGRATIONS[v](r.result, r.transaction); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('Database blocked by another open tab'));
  });
  db.onversionchange = () => { db.close(); alert('The app was updated in another tab. Please reload this page.'); };
  const sv = await req(st('meta').get('schemaVersion'));
  if (!sv) await req(st('meta', 'readwrite').put({ key: 'createdAt', value: new Date().toISOString() }));
  if (!sv || sv.value < VERSION) await req(st('meta', 'readwrite').put({ key: 'schemaVersion', value: VERSION }));
}
export const all = n => req(st(n).getAll());
export const put = (n, v) => req(st(n, 'readwrite').put(v));
export const get = (n, k) => req(st(n).get(k));
export const del = (n, k) => req(st(n, 'readwrite').delete(k));
export const putMany = (n, arr) => new Promise((res, rej) => {
  const t = db.transaction(n, 'readwrite'), s = t.objectStore(n);
  arr.forEach(v => s.put(v)); t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error);
});
export const analyticsCfg = async () => ({ ...DEFAULT_ANALYTICS, ...((await get('settings', 'analytics')) || {}) });
export const planCfg = async () => normPlanCfg({ ...DEFAULT_PLAN, ...((await get('settings', 'plan')) || {}) });
export const screenCfg = async () => ({ ...DEFAULT_SCREEN, ...((await get('settings', 'screening')) || {}) });
export const blocksCfg = async () => normBlocks(((await get('settings', 'blocks')) || {}).value);
export const goalsCfg = async () => ((await get('settings', 'goals')) || {}).value || {};
export const assessTypes = async () => (((await get('settings', 'assessTypes')) || { value: DEFAULT_TYPES }).value).map(normTool);
export const errCats = async () => ((await get('settings', 'errCats')) || { value: DEFAULT_ERRCATS }).value;
const twoStores = (fn) => new Promise((res, rej) => {
  const t = db.transaction(['assessments', 'assessmentRows'], 'readwrite');
  fn(t.objectStore('assessments'), t.objectStore('assessmentRows'));
  t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error);
});
// Read only the rows for one assessment through the assessmentId index (schema 8).
const rowsByAssessment = id => new Promise((res, rej) => {
  const r = st('assessmentRows').index('assessmentId').getAll(id);
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
export const rowsForAssessment = rowsByAssessment;
export async function saveAssessment(a, rows) {
  const old = await rowsByAssessment(a.id);
  await twoStores((sa, sr) => { old.forEach(r => sr.delete(r.id)); sa.put(a); rows.forEach(r => sr.put(r)); });
}
export async function purgeAssessment(id) {
  const old = await rowsByAssessment(id);
  await twoStores((sa, sr) => { old.forEach(r => sr.delete(r.id)); sa.delete(id); });
}
// One-time, idempotent seed of FAR + subjects + flags (deterministic ids; never touches progress).
export async function seed() {
  if (!(await get('meta', 'seeded2'))) {
    // FAR is seeded from the official CPALE syllabus (data/syllabi.json) only; the legacy
    // 139-file materials index (data/far-index.json) is no longer used.
    await putMany('subjects', SUBJECTS.map((id, i) => ({ id, name: id, targetDate: '', order: i })));
    await putMany('flags', DEFAULT_FLAGS);
    await put('meta', { key: 'seeded2', value: new Date().toISOString() });
  }
  await seedTopicCatalog();
  await numberCodes();
}
// One-time move of the sheet's numbers ("3.0", "2.1") to chart-of-accounts blocks (3000, 3100).
// It only rewrites codes that are empty or still the sheet's own number, so a code you typed stays.
// The old number is kept in `ref`; ids do not change, so ticks and ratings are untouched.
async function numberCodes() {
  if (await get('meta', 'numbered1')) return;
  try {
    // Block codes belong to the CPALE tree only. INTEG topics keep their own names.
    const nodes = await all('nodes'), changed = applyBlockCodes(nodes.filter(n => n.track !== 'integ'));
    if (changed.length) await putMany('nodes', changed);
    await put('meta', { key: 'numbered1', value: new Date().toISOString() });
  } catch (e) { await logError(e, 'numbering'); }
}
// Stage 4.1: use the reviewed Notes Reference crosswalk as the visible CPALE catalog. Existing
// CPALE rows are test data: soft-hide that old tree, preserve unrelated INTEG nodes, and seed the
// flat catalog with stable IDs. Progress and assessment stores are not migrated to different IDs.
async function seedTopicCatalog() {
  if (await get('meta', 'seededCatalog41')) return;
  const items = await (await fetch('data/topic-catalog.json')).json();
  if (!Array.isArray(items) || items.length !== 198) throw new Error('The reviewed topic catalog must contain 198 active topics.');
  const ids = items.map(x => String(x.id || ''));
  if (new Set(ids).size !== ids.length || items.some(x => !SUBJECTS.includes(x.subject) || !x.title || !String(x.id).startsWith(x.subject + '-')))
    throw new Error('The reviewed topic catalog has missing, duplicated, or invalid subject-prefixed IDs.');
  const now = new Date().toISOString();
  const old = (await all('nodes')).filter(n => n.track !== 'integ' && !n.removedAt).map(n => ({ ...n, removedAt: now, removedBy: 'stage4.1-catalog' }));
  await putMany('nodes', [...old, ...catalogNodes(items)]);
  await put('meta', { key: 'seededCatalog41', value: now });
}
export const clear = n => req(st(n, 'readwrite').clear());
export async function logError(e, ctx = '') {
  try {
    await put('errorLog', { ts: new Date().toISOString(), message: String((e && e.message) || e), stack: String((e && e.stack) || ''), ctx });
    const keys = await req(st('errorLog').getAllKeys());
    for (const k of keys.slice(0, Math.max(0, keys.length - 200))) await req(st('errorLog', 'readwrite').delete(k));
  } catch (x) { console.error('logError failed', x, e); }
}
export async function exportAll() {
  const o = { app: 'cpale-tracker', backupFormat: 2, schemaVersion: VERSION, exportedAt: new Date().toISOString() };
  for (const n of DATA_STORES) o[n] = await all(n);
  return o;
}

export const SCHEMA_VERSION = VERSION;
export const backupMeta = async () => ({ reminderDays: 14, lastBackupAt: null, ...((await get('settings', 'backupMeta')) || {}) });
export const markBackup = async () => put('settings', { ...(await backupMeta()), key: 'backupMeta', lastBackupAt: new Date().toISOString() });
export const setReminder = async days => put('settings', { ...(await backupMeta()), key: 'backupMeta', reminderDays: days });
export async function counts() {
  const o = {};
  for (const n of [...DATA_STORES, 'errorLog']) o[n] = await req(st(n).count());
  return o;
}
// All-or-nothing: one transaction over every data store. The error log is left alone.
function replaceStores(stores) {
  return new Promise((res, rej) => {
    const t = db.transaction(DATA_STORES, 'readwrite');
    t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error || new Error('Operation aborted; no data was changed.'));
    try { for (const n of DATA_STORES) { const s = t.objectStore(n); s.clear(); (stores[n] || []).forEach(r => s.put(r)); } }
    catch (e) { try { t.abort(); } catch (_) {} rej(e); }
  });
}
export const restoreAll = stores => replaceStores(stores);
export async function resetAll() {
  const meta = await all('meta'), keep = await get('settings', 'backupMeta');
  const createdAt = (meta.find(m => m.key === 'createdAt') || {}).value || new Date().toISOString();
  await replaceStores({ meta: [{ key: 'schemaVersion', value: VERSION }, { key: 'createdAt', value: createdAt }], settings: keep ? [keep] : [] });
  // Documents and test files are not part of a backup, so a full reset must remove them by hand.
  for (const d of await all('docs')) await del('docs', d.id);
  for (const f of await all('testfiles')) await del('testfiles', f.id);
}
