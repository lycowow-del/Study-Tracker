// Testbank storage. The source file bytes live in the `testfiles` store on this device only:
// they are not in the JSON backup. Questions are in `questions` and are backed up.
import * as db from './db.js';
import { stemHash } from './testbank-text.js';

const FILES = 'testfiles', QUESTIONS = 'questions';
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

export const listFiles = async () => (await db.all(FILES)).sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt)));
export const listQuestions = () => db.all(QUESTIONS);
export const questionsOfFile = async id => (await listQuestions()).filter(q => q.sourceId === id);
export const bankHashes = async () => new Set((await listQuestions()).map(q => q.hash));

// One import: the file and the accepted questions. Questions are written in one call. A failed
// question write removes the file record, so a half import never stays.
export async function acceptImport({ name, kind, size, data, subject, words = 0, questions = [] }) {
  const now = new Date().toISOString(), sourceId = uid('tf');
  const rows = (Array.isArray(questions) ? questions : []).map(q => ({
    id: uid('q'),
    sourceId,
    subject: String(subject || ''),
    topicIds: (q.topicIds || []).filter(Boolean).slice(0, 1),
    type: q.type || 'identification',
    stem: String(q.stem || '').trim(),
    choices: (q.choices || []).map(c => ({ key: String(c.key || ''), text: String(c.text || '') })),
    answerKey: String(q.answerKey || ''),
    answerText: String(q.answerText || ''),
    explanation: String(q.explanation || ''),
    aiConfidence: null,
    accepted: true,
    edited: !!q.edited,
    createdAt: now,
    hash: stemHash(q.stem)
  }));
  await db.put(FILES, {
    id: sourceId, name: String(name || ''), kind, size: Number(size) || 0,
    subject: String(subject || ''), words: Number(words) || 0, addedAt: now,
    questionCount: rows.length, data
  });
  try { await db.putMany(QUESTIONS, rows); }
  catch (e) { await db.del(FILES, sourceId); throw e; }
  return { sourceId, count: rows.length };
}

// Remove a file and its questions. Quiz runs that used them stay as history.
export async function removeFile(id) {
  for (const q of await questionsOfFile(id)) await db.del(QUESTIONS, q.id);
  await db.del(FILES, id);
}

export const removeQuestion = id => db.del(QUESTIONS, id);

export async function fileUsage() {
  const list = await db.all(FILES);
  return { count: list.length, bytes: list.reduce((a, f) => a + (Number(f && f.size) || 0), 0) };
}

export const clearTestFiles = async () => { for (const f of await db.all(FILES)) await db.del(FILES, f.id); };

// Saved builds and the quiz setting live in `settings`, the same place as the other app settings.
export const SETS_KEY = 'testbankSets', CFG_KEY = 'testbankCfg';
export async function listSets() {
  const r = await db.get('settings', SETS_KEY);
  return Array.isArray(r && r.value) ? r.value : [];
}
export const saveSets = list => db.put('settings', { key: SETS_KEY, value: Array.isArray(list) ? list : [] });
export async function quizCfg() {
  const r = (await db.get('settings', CFG_KEY)) || {};
  return { writeAssessments: !!r.writeAssessments };
}
export const saveQuizCfg = cfg => db.put('settings', { key: CFG_KEY, writeAssessments: !!cfg.writeAssessments });

// Quiz runs are backed up with the questions. A run keeps its own copy of each question.
export const listRuns = async () => (await db.all('quizRuns')).sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
export const getRun = id => db.get('quizRuns', id);
export const putRun = r => db.put('quizRuns', r);
export const newRunId = () => 'qr' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
