// Pure quiz helpers: filter the bank, order it by a mix, build a run, score it, and turn a
// finished run into one assessment. No DOM and no IndexedDB, so Node tests can use them.
export const MIXES = [['random', 'Random'], ['weakest', 'Weakest topics first'], ['new', 'Not quizzed yet']];
export const TYPES = [['', 'All types'], ['mcq', 'Multiple choice'], ['truefalse', 'True or false'], ['identification', 'Identification']];

export function shuffle(list, rnd = Math.random) {
  const a = (Array.isArray(list) ? list : []).slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function filterPool(questions, { subject = '', topicIds = [], type = '' } = {}) {
  const t = new Set(Array.isArray(topicIds) ? topicIds : []);
  return (Array.isArray(questions) ? questions : []).filter(q =>
    (!subject || q.subject === subject) &&
    (!t.size || (q.topicIds || []).some(id => t.has(id))) &&
    (!type || q.type === type));
}

// The weakest topic of a question decides its place. A topic with no self-rating goes after the
// rated ones, because a quiz should test what you already know is weak first.
const weakest = (q, selfOf) => {
  const ratings = (q.topicIds || []).map(id => Number(selfOf(id))).filter(n => Number.isFinite(n) && n >= 1);
  return ratings.length ? Math.min(...ratings) : 11;
};

export function orderPool(list, mix = 'random', { selfOf = () => null, quizzed = new Set(), rnd = Math.random } = {}) {
  const base = shuffle(list, rnd);
  if (mix === 'weakest') return base.sort((a, b) => weakest(a, selfOf) - weakest(b, selfOf));
  if (mix === 'new') return base.sort((a, b) => Number(quizzed.has(a.id)) - Number(quizzed.has(b.id)));
  return base;
}

// One question as the runner needs it. Choices are copied and shuffled, so the run is a snapshot:
// deleting the source file later does not break a saved run.
export function quizItems(list, { rnd = Math.random } = {}) {
  return (Array.isArray(list) ? list : []).map(q => ({
    questionId: q.id,
    type: q.type,
    stem: q.stem,
    choices: shuffle(q.choices || [], rnd),
    answerKey: q.answerKey || '',
    answerText: q.answerText || '',
    explanation: q.explanation || '',
    topicIds: (q.topicIds || []).slice(),
    choice: '',
    correct: null,
    ms: 0
  }));
}

export function buildQuiz(questions, cfg = {}, ctx = {}) {
  const pool = filterPool(questions, cfg);
  const ordered = orderPool(pool, cfg.mix, ctx);
  const count = Math.max(1, Number(cfg.count) || 10);
  return { matched: pool.length, items: quizItems(ordered.slice(0, count), ctx) };
}

const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// An identification answer is right when it matches the answer text or the key, ignoring case and
// spacing. A choice answer is right when the letter matches.
export function isCorrect(item, given) {
  const g = String(given == null ? '' : given).trim();
  if (!g) return false;
  if (item.type === 'identification') return norm(g) === norm(item.answerText) || (!!item.answerKey && norm(g) === norm(item.answerKey));
  return g.toUpperCase() === String(item.answerKey || '').toUpperCase();
}

export const scoreRun = run => {
  const items = (run && run.items) || [];
  const done = items.filter(i => i.correct === true || i.correct === false);
  const correct = done.filter(i => i.correct).length;
  return { answered: done.length, count: items.length, correct, accuracy: done.length ? 100 * correct / done.length : null };
};

export function newRun(items, { id = '', subject = '', topicIds = [], now = new Date().toISOString() } = {}) {
  return {
    id, builtAt: now, startedAt: now, finishedAt: null, subject,
    topicIds: (Array.isArray(topicIds) ? topicIds : []).slice(),
    count: (items || []).length, correct: 0, accuracy: null,
    items: items || [], savedAssessmentId: ''
  };
}

// The wrong ones keep their stem, choices and answer, with the answer cleared for a new try.
export function wrongItems(run) {
  return ((run && run.items) || []).filter(i => i.correct === false)
    .map(i => ({ ...i, choices: (i.choices || []).map(c => ({ ...c })), topicIds: (i.topicIds || []).slice(), choice: '', correct: null, ms: 0 }));
}

const localISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// One assessment with one row per topic, so the quiz counts as quiz accuracy evidence for Recall.
// A question with no topic cannot join a breakdown; if none has a topic, nothing is written.
export function assessmentFromRun(run, { typeId = '', attemptKind = 'first', attemptNo = 1, name = 'Testbank quiz', now = new Date() } = {}) {
  const items = ((run && run.items) || []).filter(i => i.correct === true || i.correct === false);
  if (!items.length) return null;
  const by = new Map();
  let noTopic = 0;
  for (const it of items) {
    const ids = (it.topicIds || []).filter(Boolean);
    if (!ids.length) { noTopic++; continue; }
    for (const id of ids) {
      const row = by.get(id) || { groupId: id, mode: 'count', correct: 0, total: 0, unanswered: 0 };
      row.total += 1;
      if (it.correct) row.correct += 1;
      by.set(id, row);
    }
  }
  const rows = [...by.values()];
  if (!rows.length) return null;
  const now2 = now instanceof Date ? now : new Date(now);
  const iso = now2.toISOString();
  const ms = items.reduce((a, i) => a + (Number(i.ms) || 0), 0);
  const minutes = ms > 0 ? Math.max(1, Math.round(ms / 60000)) : null;
  const notes = `From a Testbank quiz (${items.length} question(s)).` + (noTopic ? ` ${noTopic} had no topic and are not in the breakdown.` : '');
  return {
    assessment: {
      id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      subject: String(run.subject || ''), track: 'cpale', name, typeId,
      date: localISO(now2), time: '', minutes, difficulty: '', scheduled: false,
      attemptKind, attemptNo, expected: null, notes, correctiveAction: '',
      errorCounts: {}, createdAt: iso, updatedAt: iso, removedAt: null
    },
    rows
  };
}
