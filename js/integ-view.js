import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, localISO, overall, kidsOf, filesUnder, markRemoved, nodeTrack } from './model.js';
import { getSubj, setSubj } from './views.js';
import { DAY_NAMES, WEEK_ORDER, grade, whatIf, normCfg, validClass, overlap, hoursOf, weeklyHours, classesByDay } from './integ.js';
import { addDays, freeHours, classHoursOn } from './planner.js';
import { normTask, inTerm, classEntries } from './tasks.js';
import { trackOf, entriesForType, typeAverage } from './track.js';
import { buildIntegPlan, rankSubjects } from './integ-plan.js';
import { OPTIONAL_COLS, summarize, stagesOf, scoreOf, needsReview, reviewReason, statusOf, withStage, parseTopicNames, phasesFor, normPhases, weightTotal, balanceWeights, newPhaseId, integTopics, subjectMastery, pickTopics, normName } from './integ-topics.js';
import { isDate } from './sprint2.js';
import { addCalendarDays, pullDueBeforeAssessment, dueStatus, completeRecall, bandOf, pctOf, bandToRating, ratingToBand, BAND_LABEL, bandOfRecall, dueByTopic, normRecallCfg } from './recall.js';

const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const fmt = n => (n == null || !Number.isFinite(n) ? '–' : (Math.round(n * 100) / 100).toFixed(2));
const hrs = n => (Math.round(n * 10) / 10) + ' h';

export async function integPage(root) {
  const query = new URLSearchParams((location.hash.split('?')[1] || ''));
  const S = { tab: query.get('tab') || 'dashboard', subj: query.get('subj') || getSubj(), calMonth: localISO().slice(0, 7), calDay: localISO(), calScope: 'integ', horizon: 7, preview: null, filter: 'all', q: '', refocus: false, recallTopicId: query.get('recall') || '', recallText: '', recallSubmitted: false, recallRight: '', recallTotal: '20' };
  setSubj(S.subj);
  if (!['dashboard', 'grades', 'tracker', 'results', 'classes'].includes(S.tab)) S.tab = 'dashboard';
  let progress = {}, classes = [], rows = [], term = { start: '', end: '' }, plan = null, tasks = [], assess = [], aRows = [], recalls = [], types = [], cats = [], scoreMap = new Map(), exam = '', ip = { items: [], mode: 'order', order: [...SUBJECTS] }, cpaleItems = [], nodes = [], phCfg = {}, hiddenCols = new Set();
  const load = async () => {
    [classes, rows, tasks, assess, aRows, recalls, types, nodes, cats] = await Promise.all([db.all('classes'), db.all('integ'), db.all('tasks'), db.all('assessments'), db.all('assessmentRows'), db.all('recalls'), db.assessTypes(), db.all('nodes'), db.errCats()]);
    plan = await db.planCfg();
    cpaleItems = await db.all('plan');
    phCfg = (await db.get('settings', 'integPhases')) || {};
    hiddenCols = new Set(((await db.get('settings', 'integCols')) || {}).hidden || []);
    progress = Object.fromEntries((await db.all('progress')).map(p => [p.id, p]));
    term = (await db.get('settings', 'integTerm')) || { start: '', end: '' };
    if (!term.start && !term.end) term = { start: '', end: '' };
    exam = ((await db.get('settings', 'exam')) || {}).date || '';
    const savedIp = (await db.get('settings', 'integPlan')) || {};
    ip = { items: Array.isArray(savedIp.items) ? savedIp.items : [], mode: savedIp.mode === 'weakest' ? 'weakest' : 'order', order: Array.isArray(savedIp.order) && savedIp.order.length ? savedIp.order : [...SUBJECTS] };
    // One score per saved assessment, computed the same way Assessment History shows it.
    const by = new Map();
    for (const r of aRows) (by.get(r.assessmentId) || by.set(r.assessmentId, []).get(r.assessmentId)).push(r);
    scoreMap = new Map(assess.filter(a => !a.removedAt).map(a => [a.id, overall(by.get(a.id) || []).score]));
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const cfgFor = subj => normCfg(rows.find(r => r.id === subj));
  const saveCfg = (subj, cfg) => db.put('integ', { ...cfg, id: subj });
  // Logged Integ results for this subject, newest first.
  const integList = () => assess.filter(a => !a.removedAt && trackOf(a) === 'integ' && a.subject === S.subj)
    .map(a => ({ ...a, score: scoreMap.get(a.id) })).sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const avgOf = typeId => typeAverage(integList().filter(a => a.typeId === typeId).map(a => a.score));
  const typeName = id => (types.find(t => t.id === id) || { name: '(removed type)' }).name;

  // ---- grade calculator ----
  const gradePanel = () => {
    const cfg = cfgFor(S.subj);
    // A component with no score of its own uses the average of its logged Integ results.
    const eff = { ...cfg, components: cfg.components.map(c => ({ ...c, score: c.score == null && c.srcTypeId ? avgOf(c.srcTypeId).avg : c.score })) };
    const g = grade(eff), w = whatIf(eff);
    const save = next => run(() => saveCfg(S.subj, next), 'integ grade');
    const comp = cfg.components;
    const table = h('table', { class: 'integ-table' },
      h('tr', {}, ['Component', 'Weight %', 'Score %', 'Fill from', ''].map(x => h('th', {}, x))),
      ...comp.map((c, i) => {
        const name = h('input', { type: 'text', value: c.name, 'aria-label': 'Component name', placeholder: 'Quizzes' });
        const weight = h('input', { type: 'number', min: 0, max: 100, step: 1, value: c.weight, 'aria-label': 'Weight for ' + c.name });
        const score = h('input', { type: 'number', min: 0, max: 100, step: 0.01, value: c.score == null ? '' : c.score, placeholder: '–', 'aria-label': 'Score for ' + c.name });
        const push = () => {
          const list = cfg.components.map((x, j) => (j === i ? { ...x, name: name.value.trim() || x.name, weight: Math.max(0, Number(weight.value) || 0), score: score.value === '' ? null : Math.min(100, Math.max(0, Number(score.value))) } : x));
          save({ ...cfg, components: list });
        };
        name.addEventListener('change', push); weight.addEventListener('change', push); score.addEventListener('change', push);
        const auto = c.srcTypeId ? avgOf(c.srcTypeId) : { n: 0, avg: null };
        const note = c.srcTypeId
          ? (auto.n ? `${auto.n} INTEG result(s) · average ${fmt(auto.avg)}%` : 'No INTEG results of this type yet')
          : null;
        score.placeholder = auto.avg == null ? '–' : fmt(auto.avg);
        const src = h('select', { 'aria-label': 'Fill from for ' + c.name, title: 'Fill a blank score from logged INTEG results' },
          [['', 'Manual entry'], ...types.map(t => [t.id, t.name])].map(([v, l]) => h('option', { value: v, selected: (c.srcTypeId || '') === v }, l)));
        src.addEventListener('change', () => save({ ...cfg, components: cfg.components.map((x, j) => (j === i ? { ...x, srcTypeId: src.value } : x)) }));
        return h('tr', {}, h('td', {}, name), h('td', {}, weight),
          h('td', {}, score, note ? h('div', { class: 'mut', style: 'font-size:11px' }, note) : null), h('td', {}, src),
          h('td', {}, h('button', { 'aria-label': 'Remove ' + c.name, onclick: () => save({ ...cfg, components: cfg.components.filter((_, j) => j !== i) }) }, '×')));
      }));
    const cutoff = h('input', { type: 'number', min: 0, max: 100, step: 1, value: cfg.cutoff, 'aria-label': 'Passing cut-off' });
    cutoff.addEventListener('change', () => save({ ...cfg, cutoff: Math.min(100, Math.max(0, Number(cutoff.value) || 0)) }));
    const mode = h('select', { 'aria-label': 'Grading mode' }, ['raw', 'transmute'].map(v => h('option', { value: v, selected: cfg.mode === v }, v === 'raw' ? 'Raw percentage' : 'Transmutation formula')));
    mode.addEventListener('change', () => save({ ...cfg, mode: mode.value }));
    const base = h('input', { type: 'number', min: 0, max: 99, step: 1, value: cfg.base, 'aria-label': 'Transmutation base grade' });
    base.addEventListener('change', () => save({ ...cfg, base: Math.min(99, Math.max(0, Number(base.value) || 0)) }));
    return h('section', { class: 'panel' },
      h('div', { class: 'hrow1', style: 'justify-content:space-between;margin:0 0 8px' }, h('h2', {}, 'INTEG grade · ' + S.subj), h('span', { class: 'mut' }, 'Editable rules')),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'Set the components and weights your INTEG course uses. A blank score is work you have not done yet, and the what-if target uses it. "Fill from" takes the average of the INTEG results you logged for that type; type a score to override it, or clear the box to go back to the average.'),
      h('div', { class: 'table-scroll' }, table),
      h('div', { class: 'integ-actions' }, h('button', { onclick: () => save({ ...cfg, components: [...cfg.components, { id: uid(), name: 'New component', weight: 0, score: null, srcTypeId: '' }] }) }, '+ Add component')),
      h('div', { class: 'planner-fields integ-settings' },
        h('label', {}, 'Passing cut-off %', cutoff),
        h('label', {}, 'Mode', mode),
        cfg.mode === 'transmute' ? h('label', {}, 'Base grade', base) : null),
      cfg.mode === 'transmute' ? h('p', { class: 'mut' }, `Transmutation: ${fmt(cfg.base)} + raw × (100 − ${fmt(cfg.base)}) ÷ 100. Edit the base grade to match your school's formula.`) : null,
      h('div', { class: 'integ-cards' },
        card('Current grade', g.raw == null ? '–' : fmt(g.raw) + '%', g.doneWeight ? `${Math.round(g.doneWeight)}% of the weight scored` : 'No scores yet'),
        card('Final grade', g.final == null ? '–' : fmt(g.final) + '%', g.final == null ? 'Add a score to see the grade' : g.passed ? 'At or above the cut-off' : 'Below the cut-off', g.final == null ? '' : g.passed ? 'ok' : 'bad'),
        card('What-if target', w.needed == null ? '–' : fmt(Math.max(0, w.needed)) + '%', w.message, w.status === 'impossible' ? 'bad' : w.status === 'secure' ? 'ok' : '')));
  };
  const card = (label, value, sub, tone = '') => h('div', { class: 'integ-card ' + tone }, h('span', {}, label), h('strong', {}, value), h('small', {}, sub));

  // ---- tracker: INTEG topics as a table. Phases are editable columns with their own weights, per subject. ----
  // Topics use the same stores as the CPALE syllabus (nodes + progress), marked with track: 'integ'. They are a flat list:
  // topics saved under an older chapter still show, in the same order.
  const myNodes = () => nodes.filter(n => n.subject === S.subj && nodeTrack(n) === 'integ' && !n.removedAt);
  const rootNode = () => myNodes().find(n => n.kind === 'topic' && !n.parent) || null;
  const phases = () => phasesFor(phCfg, S.subj);
  const topicNodes = () => myNodes().filter(n => n.kind === 'file').sort((a, b) => (a.order || 0) - (b.order || 0));
  const syllabusTopics = () => nodes.filter(n => n.subject === S.subj && nodeTrack(n) === 'cpale' && n.kind === 'group' && !n.removedAt)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const availableSyllabusTopics = () => {
    const used = new Set(topicNodes().map(n => normName(n.name)));
    return syllabusTopics().filter(n => !used.has(normName(n.name)));
  };
  const nowISO = () => new Date().toISOString();
  const ensureRoot = async () => {
    const r = rootNode();
    if (r) return r;
    const t = { id: `i:${S.subj}:sheet`, subject: S.subj, track: 'integ', kind: 'topic', parent: null, name: S.subj, order: 0, createdAt: nowISO(), updatedAt: nowISO(), removedAt: null };
    await db.put('nodes', t); return t;
  };
  const newTopic = (r, name, order) => ({ id: 'i:' + S.subj + ':' + uid(), subject: S.subj, track: 'integ', kind: 'file', parent: r.id, name, order, createdAt: nowISO(), updatedAt: nowISO(), removedAt: null });
  const addTopics = names => run(async () => {
    const r = await ensureRoot();
    let order = topicNodes().length;
    for (const name of names) await db.put('nodes', newTopic(r, name, order++));
  }, 'add INTEG topic');
  const renameNode = (n, name) => { const v = name.trim(); if (!v || v === n.name) return; run(() => db.put('nodes', { ...n, name: v, updatedAt: nowISO() }), 'rename INTEG topic'); };
  const removeTopic = n => {
    if (!confirm(`Remove "${n.name}"? You can restore it in Settings > Recently removed.`)) return;
    run(() => db.putMany('nodes', markRemoved(nodes, n.id, nowISO())), 'remove INTEG topic');
  };
  const patchProgress = (n, patch) => run(() => db.put('progress', { ...(progress[n.id] || { id: n.id }), ...patch, updatedAt: nowISO() }), 'INTEG topic');
  const setStage = (n, key, on) => run(() => db.put('progress', withStage(progress[n.id] || { id: n.id }, key, on, phases())), 'INTEG phase');
  const topicRecalls = id => recalls.filter(r => r.topicId === id);
  const completedRecalls = id => topicRecalls(id).filter(r => r.status === 'completed').sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)) || String(a.createdAt).localeCompare(String(b.createdAt)));
  const topicAssessmentEvents = id => assess.filter(a => !a.removedAt && trackOf(a) === 'integ' && a.date && a.date >= localISO() && aRows.some(r => r.assessmentId === a.id && r.groupId === id)).map(a => ({ topicId: id, date: a.date }));
  // One due date per topic (cached until the data reloads): the latest review's next date, or the first review a plan tick scheduled.
  let dueCache = { r: null, p: null, map: new Map() };
  const dueInfo = id => {
    if (dueCache.r !== recalls || dueCache.p !== progress) dueCache = { r: recalls, p: progress, map: dueByTopic(recalls, progress) };
    return dueCache.map.get(id) || null;
  };
  const dueForTopic = id => {
    const info = dueInfo(id);
    return info ? pullDueBeforeAssessment(info.due, topicAssessmentEvents(id), id, localISO(), info.completedAt || localISO()) : '';
  };
  const openRecall = async topic => {
    S.recallTopicId = topic.id; S.recallSubmitted = false;
    const draftId = `draft:${topic.id}`, draft = recalls.find(r => r.id === draftId);
    S.recallText = draft?.response || '';
    if (!draft) { const fresh = { id: draftId, topicId: topic.id, subject: topic.subject, topicName: topic.name, status: 'draft', response: '', startedAt: nowISO() }; await db.put('recalls', fresh); recalls.push(fresh); }
    S.tab = 'tracker'; draw();
  };
  const saveRecallDraft = async () => {
    if (!S.recallTopicId) return;
    const topic = topicNodes().find(n => n.id === S.recallTopicId); if (!topic) return;
    const draft = { id: `draft:${topic.id}`, topicId: topic.id, subject: topic.subject, topicName: topic.name, status: 'draft', response: S.recallText, startedAt: recalls.find(r => r.id === `draft:${topic.id}`)?.startedAt || nowISO(), updatedAt: nowISO() };
    await db.put('recalls', draft);
    const index = recalls.findIndex(r => r.id === draft.id); if (index >= 0) recalls[index] = draft; else recalls.push(draft);
  };
  // input: { score: { correct, total } } for a question set, or { rating } when there were no questions.
  const finishRecall = async input => {
    const topic = topicNodes().find(n => n.id === S.recallTopicId); if (!topic) return;
    const history = completedRecalls(topic.id), attemptNo = history.length + 1, completedAt = localISO();
    const rc = normRecallCfg(plan);
    let band, score = null;
    if (input.score) {
      const correct = Number(input.score.correct), total = Number(input.score.total), pct = pctOf(correct, total);
      score = { correct, total, pct }; band = bandOf(pct, rc);
    } else band = ratingToBand(input.rating);
    const rating = bandToRating(band);
    const topicRows = aRows.filter(r => {
      const a = assess.find(x => x.id === r.assessmentId), type = types.find(x => x.id === (a || {}).typeId) || {};
      const evidenceType = type.activity === 'Quiz' || /quiz|exam|test|preboard/i.test(`${type.name || ''} ${a?.name || ''}`);
      return a && evidenceType && trackOf(a) === 'integ' && a.subject === topic.subject && r.groupId === topic.id && r.mode !== 'pct'
        && isDate(a.date) && a.date >= addCalendarDays(completedAt, -30);
    });
    const quizTotal = topicRows.reduce((sum, r) => sum + Number(r.total || 0), 0), quizAnswered = topicRows.reduce((sum, r) => sum + Number(r.total || 0) - Number(r.unanswered || 0), 0), quizCorrect = topicRows.reduce((sum, r) => sum + Number(r.correct || 0), 0);
    const quizAccuracy = quizTotal >= 5 && quizAnswered ? 100 * quizCorrect / quizAnswered : null;
    const trackerMastery = scoreOf(progress[topic.id] || {}, phasesFor(phCfg, topic.subject));
    // Reviews already due on each day, so a new date can move a day off a crowded one.
    if (dueCache.r !== recalls || dueCache.p !== progress) dueInfo('');
    const crowd = {};
    for (const [id, info] of dueCache.map) if (id !== topic.id) crowd[info.due] = (crowd[info.due] || 0) + 1;
    const out = completeRecall({ prior: history, all: recalls.filter(r => r.status === 'completed'), completedAt, band, trackerMastery, quizAccuracy, cfg: plan, boardDate: isDate(exam) ? exam : '', load: crowd });
    const rec = { id: uid(), topicId: topic.id, subject: topic.subject, topicName: topic.name, status: 'completed', attemptNo, response: S.recallText.trim(), rating, band, score, completedAt, createdAt: nowISO(), nextDue: out.nextDue, sched: out.sched, evidence: { trackerMastery, quizAccuracy, quizQuestions: quizTotal } };
    await db.put('recalls', rec); await db.del('recalls', `draft:${topic.id}`);
    // A Weak result lowers the topic's confidence to Low, so the Tracker and the planner treat it as weak.
    if (band === 'weak') {
      const cur = progress[topic.id] || { id: topic.id }, v = Number(cur.self);
      await db.put('progress', { ...cur, self: Number.isInteger(v) && v >= 1 && v < 4 ? v : 4, updatedAt: nowISO() });
    }
    S.recallTopicId = ''; S.recallText = ''; S.recallSubmitted = false; S.recallRight = ''; S.recallTotal = '20';
    await load();
    toast(`${BAND_LABEL[band]}${score ? ` · ${score.correct}/${score.total} (${score.pct}%)` : ''} · next review ${out.nextDue}${band === 'weak' ? ' · confidence set to Low' : ''}${out.sched.leech ? ' · re-read your notes for this topic' : ''}`);
    draw();
  };
  const deleteRecallHistory = topic => {
    if (!confirm(`Delete all Recall attempts and drafts for “${topic.name}”? This cannot be undone.`)) return;
    run(async () => { for (const r of topicRecalls(topic.id)) await db.del('recalls', r.id); S.recallTopicId = ''; S.recallText = ''; S.recallSubmitted = false; }, 'delete recall history');
  };
  // Phase columns: stored per subject in settings, so adding a phase adds it to every topic of that subject.
  const savePhases = list => run(() => db.put('settings', { key: 'integPhases', bySubject: { ...(phCfg.bySubject || {}), [S.subj]: normPhases(list) } }), 'INTEG phases');
  const editPhase = (id, patch) => savePhases(phases().map(p => (p.id === id ? { ...p, ...patch } : p)));
  const addPhase = () => savePhases([...phases(), { id: newPhaseId(), name: 'New phase', weight: 0 }]);
  const removePhase = ph => { if (confirm(`Remove the "${ph.name}" column for every ${S.subj} topic? Ticks already saved are kept but stop counting.`)) savePhases(phases().filter(p => p.id !== ph.id)); };
  const toggleCol = (key, on) => run(() => db.put('settings', { key: 'integCols', hidden: [...OPTIONAL_COLS.map(c => c[0]).filter(k => (k === key ? !on : hiddenCols.has(k)))] }), 'INTEG columns');

  const trackerPanel = () => {
    const today = localISO(), ph = phases(), tn = topicNodes(), ids = tn.map(t => t.id), total = weightTotal(ph);
    const sum = summarize(ids, progress, today, 14, ph);
    const discussed = ids.filter(id => progress[id] && progress[id].discussedOn).length;
    const show = k => !hiddenCols.has(k);
    const rowsAll = tn.map(t => ({ t, rec: progress[t.id] || {} }));
    const cnt = { all: rowsAll.length, new: 0, progress: 0, done: 0, review: 0 };
    for (const r of rowsAll) { cnt[statusOf(r.rec, ph)]++; if (needsReview(r.rec, today, 14, ph)) cnt.review++; }
    const q = S.q.trim().toLowerCase();
    const rows = rowsAll.filter(({ t, rec }) => (!q || t.name.toLowerCase().includes(q)) && (S.filter === 'all' || (S.filter === 'review' ? needsReview(rec, today, 14, ph) : statusOf(rec, ph) === S.filter)));

    const phaseHead = p => {
      const nm = h('input', { class: 'ph-name', value: p.name, 'aria-label': 'Phase name' });
      nm.addEventListener('change', () => { if (nm.value.trim()) editPhase(p.id, { name: nm.value.trim() }); });
      const w = h('input', { type: 'number', class: 'ph-w', min: 0, max: 100, step: 1, value: String(p.weight), 'aria-label': 'Weight in percent: ' + p.name });
      w.addEventListener('change', () => { const v = Number(w.value); if (!Number.isFinite(v) || v < 0 || v > 100) { toast('Weight must be 0 to 100.', 'err'); draw(); return; } editPhase(p.id, { weight: v }); });
      return h('th', { scope: 'col', class: 'ph' }, h('div', { class: 'ph-box' }, nm,
        h('span', { class: 'ph-wrap' }, w, '%'),
        h('span', { class: 'mut ph-n' }, `${(sum.phases[p.id] || { done: 0 }).done}/${sum.total}`),
        ph.length > 1 ? h('button', { class: 'ph-x', 'aria-label': 'Remove phase ' + p.name, title: 'Remove this phase', onclick: () => removePhase(p) }, '×') : null));
    };
    const topicRow = ({ t, rec }) => {
      const st = stagesOf(rec, ph), sc = scoreOf(rec, ph), tick = p => {
        const inp = h('input', { type: 'checkbox', checked: st[p.id], 'aria-label': `${p.name} done: ${t.name}` });
        inp.addEventListener('change', () => setStage(t, p.id, inp.checked));
        return h('td', { class: 'c' }, inp);
      };
      const name = h('input', { class: 'trk-name', value: t.name, 'aria-label': 'Topic name' });
      name.addEventListener('change', () => renameNode(t, name.value));
      const due = dueForTopic(t.id), dueState = dueStatus(due, today), recallBtn = h('button', { class: 'chip2', onclick: () => openRecall(t) }, 'Recall');
      // The topic's own notes live in the reader, so the Recall cell also opens them.
      const notesBtn = h('a', { class: 'chip2', href: '#/reader?topic=' + encodeURIComponent(t.id), title: 'Open this topic\u2019s notes' }, 'Notes');
      const cells = [h('th', { scope: 'row', class: 'tp' }, h('div', { class: 'tp-box' }, name, h('button', { class: 'trk-x', 'aria-label': 'Remove ' + t.name, title: 'Remove topic', onclick: () => removeTopic(t) }, '×'))),
        ...ph.map(tick), h('td', { class: 'addc' }),
        h('td', {}, h('div', { class: 'prog' }, h('div', { class: 'bar' }, h('i', { class: sc >= 100 ? 'ok' : '', style: `width:${sc}%` })), h('b', {}, Math.round(sc) + '%')),
          Number(rec.planMin) > 0 ? h('small', { class: 'mut', title: 'Minutes ticked in the Planner' }, `Plan ${Math.round(Number(rec.planMin))} min`) : null),
        h('td', {}, h('div', { class: 'recall-action' }, notesBtn, recallBtn, due ? h('small', { class: dueState === 'overdue' ? 'recall-overdue' : dueState === 'due' ? 'recall-due' : 'mut' }, `${dueState === 'overdue' ? 'Overdue' : dueState === 'due' ? 'Due today' : 'Next'} · ${due}`) : h('small', { class: 'mut' }, topicRecalls(t.id).some(r => r.status === 'draft') ? 'Draft saved' : 'Not scheduled'),
          dueInfo(t.id) && dueInfo(t.id).sched && dueInfo(t.id).sched.leech ? h('small', { class: 'recall-overdue', title: 'Weak four or more times. Re-read and rewrite your notes for this topic, then review again.' }, 'Re-read notes') : null) )];
      if (show('discussed')) {
        const talked = h('input', { type: 'checkbox', checked: !!rec.discussedOn, 'aria-label': 'Discussed: ' + t.name });
        talked.addEventListener('change', () => patchProgress(t, { discussedOn: talked.checked ? (rec.discussedOn || today) : '' }));
        const date = h('input', { type: 'date', value: rec.discussedOn || '', 'aria-label': 'Date discussed: ' + t.name, disabled: !rec.discussedOn });
        date.addEventListener('change', () => patchProgress(t, { discussedOn: date.value }));
        cells.push(h('td', {}, h('div', { class: 'disc' }, talked, date)));
      }
      if (show('conf')) {
        const conf = h('select', { class: 'self', 'aria-label': 'Confidence: ' + t.name },
          [['', 'Rate 1–10'], ...[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => [String(n), `${n} ${n >= 8 ? 'High' : n >= 5 ? 'Medium' : 'Low'}`])]
            .map(([v, l]) => h('option', { value: v, selected: String(rec.self == null ? '' : rec.self) === v }, l)));
        conf.addEventListener('change', () => patchProgress(t, { self: conf.value === '' ? null : Number(conf.value) }));
        cells.push(h('td', {}, conf));
      }
      if (show('review')) { const why = reviewReason(rec, today, 14, ph); cells.push(h('td', {}, why ? h('span', { class: 'trk-flag', title: 'Low confidence, or not touched for 14 days' }, why) : h('span', { class: 'mut' }, '–'))); }
      return h('tr', {}, ...cells);
    };

    const head = h('tr', {}, h('th', { scope: 'col', class: 'tp' }, 'Topic'), ...ph.map(phaseHead),
      h('th', { scope: 'col', class: 'addc' }, h('button', { class: 'ph-add', 'aria-label': 'Add a phase column', title: 'Add a phase for every ' + S.subj + ' topic', onclick: addPhase }, '+')),
      h('th', { scope: 'col' }, 'Progress'), h('th', { scope: 'col' }, 'Active recall'), show('discussed') ? h('th', { scope: 'col' }, 'Discussed') : null, show('conf') ? h('th', { scope: 'col' }, 'Confidence') : null, show('review') ? h('th', { scope: 'col' }, 'Review') : null);
    const chip = (k, label) => h('button', { class: 'chip2' + (S.filter === k ? ' on' : ''), onclick: () => { S.filter = k; draw(); } }, `${label} ${cnt[k]}`);
    const search = h('input', { type: 'search', class: 'trk-search', placeholder: 'Search topics', value: S.q, 'aria-label': 'Search topics' });
    search.addEventListener('input', () => { S.q = search.value; S.refocus = true; draw(); });
    if (S.refocus) { S.refocus = false; queueMicrotask(() => { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }); }
    const syllabusChoices = availableSyllabusTopics();
    const topicSelect = h('select', { class: 'trk-topic-select', 'aria-label': 'Choose an unused topic from the CPALE syllabus', disabled: !syllabusChoices.length },
      h('option', { value: '' }, syllabusChoices.length ? 'Choose a topic from the CPALE syllabus' : 'No unused syllabus topics available'),
      ...syllabusChoices.map(n => h('option', { value: n.id }, n.ref ? `${n.ref} · ${n.name}` : n.name)));
    const addFromSyllabus = h('button', { class: 'btn-primary', disabled: !syllabusChoices.length, onclick: () => {
      const selected = syllabusChoices.find(n => n.id === topicSelect.value);
      if (!selected) { toast('Choose a syllabus topic first.', 'err'); return; }
      addTopics([selected.name]);
    } }, '+ Add topic');
    const customTopicInp = h('input', { type: 'text', placeholder: 'Enter a custom topic name', 'aria-label': 'Custom INTEG topic name' });
    const addCustomBtn = h('button', { onclick: () => { const v = customTopicInp.value.trim(); if (!v) { toast('Type a topic name.', 'err'); return; } addTopics([v]); } }, '+ Add custom topic');
    customTopicInp.addEventListener('keydown', e => { if (e.key === 'Enter') addCustomBtn.click(); });
    const pasteTa = h('textarea', { rows: 4, placeholder: 'One topic per line', 'aria-label': 'Topics, one per line' });
    const doPaste = () => { const list = parseTopicNames(pasteTa.value); if (!list.length) { toast('Paste at least one topic.', 'err'); return; } addTopics(list); };
    const activeRecallTopic = topicNodes().find(n => n.id === S.recallTopicId);
    const recallPanel = activeRecallTopic ? (() => {
      const history = completedRecalls(activeRecallTopic.id), textarea = h('textarea', { rows: 8, class: 'recall-response', 'aria-label': 'Write what you remember about ' + activeRecallTopic.name, placeholder: 'Write or explain the topic from memory before checking your notes…', disabled: S.recallSubmitted }, S.recallText);
      textarea.addEventListener('input', () => { S.recallText = textarea.value; });
      textarea.addEventListener('blur', () => saveRecallDraft().catch(e => report(e, 'save recall draft')));
      const submit = h('button', { class: 'btn-primary', disabled: S.recallSubmitted, onclick: async () => {
        if (!S.recallText.trim()) { toast('Write what you remember first, or press Go to my score.', 'err'); return; }
        try { await saveRecallDraft(); S.recallSubmitted = true; draw(); } catch (e) { report(e, 'submit recall'); }
      } }, 'Submit recall');
      const skip = h('button', { onclick: async () => { try { await saveRecallDraft(); S.recallSubmitted = true; draw(); } catch (e) { report(e, 'submit recall'); } } }, 'Go to my score');
      const rc = normRecallCfg(plan);
      // The result comes from your score on a set of questions. Rating it yourself is the fallback.
      const right = h('input', { type: 'number', min: 0, step: 1, class: 'num', value: S.recallRight, 'aria-label': 'Questions right' });
      const total = h('input', { type: 'number', min: 1, step: 1, class: 'num', value: S.recallTotal, 'aria-label': 'Total questions' });
      const live = h('div', { class: 'recall-live', style: 'margin:6px 0;font-weight:600' });
      const calc = () => {
        S.recallRight = right.value; S.recallTotal = total.value;
        const c = Number(right.value), t = Number(total.value);
        if (right.value === '' || !Number.isFinite(c) || !Number.isFinite(t) || t <= 0 || c < 0 || c > t) { live.textContent = ''; return null; }
        const pct = pctOf(c, t), b = bandOf(pct, rc);
        live.textContent = `${pct}% · ${BAND_LABEL[b]}${t < rc.minQ ? ` · use at least ${rc.minQ} questions for it to count` : ''}`;
        return { c, t, b };
      };
      right.addEventListener('input', calc); total.addEventListener('input', calc); calc();
      const saveScore = h('button', { class: 'btn-primary', onclick: () => {
        const r = calc();
        if (!r) { toast('Enter how many you got right, and the total.', 'err'); return; }
        if (r.t < rc.minQ) { toast(`Use at least ${rc.minQ} questions, or rate it yourself below.`, 'err'); return; }
        finishRecall({ score: { correct: r.c, total: r.t } }).catch(e => report(e, 'finish recall'));
      } }, 'Save review');
      const ratings = [['forgot', 'Weak'], ['partly', 'Close'], ['got-it', 'Got it']];
      return h('section', { class: 'panel recall-panel', style: 'margin-bottom:10px' },
        h('div', { class: 'hrow1', style: 'justify-content:space-between' }, h('h2', {}, 'Review · ' + activeRecallTopic.name), h('button', { onclick: () => { S.recallTopicId = ''; S.recallSubmitted = false; draw(); } }, 'Close')),
        S.recallSubmitted
          ? h('p', { class: 'mut' }, `Answer a set of at least ${rc.minQ} questions or problems on this topic, new ones if you can, then enter your score. Got it is ${rc.gotIt}% or more, Close is ${rc.close}% to ${rc.gotIt - 0.1}%, and Weak is below ${rc.close}%.`)
          : h('p', { class: 'mut' }, 'Write what you can remember without opening your notes, or go straight to your score. Your draft is saved on this device.'),
        textarea,
        S.recallSubmitted
          ? h('div', { class: 'recall-rate' },
            h('div', { class: 'fieldgrid' }, h('label', { class: 'field' }, h('span', {}, 'Right'), right), h('label', { class: 'field' }, h('span', {}, 'Out of'), total)),
            live, h('div', { class: 'tool' }, saveScore, h('a', { class: 'btnlink', href: '#/reader?topic=' + encodeURIComponent(activeRecallTopic.id) }, 'Open notes and compare')),
            h('details', { class: 'more' }, h('summary', {}, 'No questions this time? Rate it yourself'),
              h('div', { class: 'tool', style: 'margin-top:6px' }, ...ratings.map(([v, label]) => h('button', { class: 'chip2', onclick: () => finishRecall({ rating: v }).catch(e => report(e, 'finish recall')) }, label)))))
          : h('div', { class: 'tool' }, submit, skip),
        history.length ? h('details', { class: 'more' }, h('summary', {}, `Past reviews (${history.length})`), ...history.slice().reverse().slice(0, 5).map(r => h('article', { class: 'recall-history' },
          h('b', {}, `${r.completedAt} · ${BAND_LABEL[bandOfRecall(r)]}${r.score ? ` · ${r.score.correct}/${r.score.total} (${r.score.pct}%)` : ''}`),
          r.response ? h('p', {}, r.response) : null, h('small', { class: 'mut' }, r.nextDue ? `Next due ${r.nextDue}${r.sched ? ` · gap ${r.sched.interval} d` : ''}` : 'No next date')))) : null,
        topicRecalls(activeRecallTopic.id).length ? h('button', { class: 'danger', onclick: () => deleteRecallHistory(activeRecallTopic) }, 'Delete this topic’s review history') : null);
    })() : null;
    return h('section', { class: 'panel' },
      recallPanel,
      h('div', { class: 'hrow1', style: 'margin:0 0 2px' }, h('h2', { style: 'margin:0' }, 'INTEG tracker · ' + S.subj), h('span', { class: 'mut', style: 'font-size:12px' }, `${sum.total} topic(s)`)),
      h('p', { class: 'mut', style: 'margin:0;font-size:12.5px' }, 'One row per topic. Edit a phase name or weight in its column header, or add a phase with +. A topic scores the weight of its ticked phases.'),
      h('div', { class: 'integ-cards' },
        card('Weighted mastery', Math.round(sum.mastery) + '%', sum.total ? `${sum.touched} of ${sum.total} topics started` : 'Add a topic to start'),
        card('Topics done', `${sum.covered} of ${sum.total}`, 'Every phase ticked'),
        card('Need review', String(sum.review), 'Low confidence or idle 14 days'),
        card('Discussed', `${discussed} of ${sum.total}`, 'In class or with a mentor')),
      h('div', { class: 'trk-tools' }, chip('all', 'All'), chip('new', 'Not started'), chip('progress', 'In progress'), chip('done', 'Done'), chip('review', 'Review'),
        h('span', { class: total === 100 ? 'trk-wt ok' : 'trk-wt bad' }, total === 100 ? 'Weights total 100% ✓' : `Weights total ${total}%`),
        total === 100 ? null : h('button', { class: 'chip2', title: 'Rescale the weights to add to 100, keeping their proportions', onclick: () => savePhases(balanceWeights(ph)) }, 'Balance to 100%'),
        search),
      h('div', { class: 'trk-tools' }, h('span', { class: 'mut' }, 'Columns:'), ...OPTIONAL_COLS.map(([k, l]) => { const b = h('input', { type: 'checkbox', checked: show(k), 'aria-label': 'Show ' + l }); b.addEventListener('change', () => toggleCol(k, b.checked)); return h('label', { class: 'chip2' }, b, ' ' + l); })),
      total === 100 ? null : h('p', { class: 'mut', style: 'margin:6px 0 0' }, 'Weights do not add to 100%, so scores are shown against the total you set. Balance them to keep the percentages simple.'),
      tn.length ? h('div', { class: 'table-scroll' }, h('table', { class: 'integ-table trk' }, h('thead', {}, head), h('tbody', {}, rows.length ? rows.map(topicRow) : h('tr', {}, h('td', { colspan: 9, class: 'mut' }, 'No topic matches this filter.')))))
        : h('div', { class: 'trk-empty' }, h('b', {}, 'No topics yet.'), h('div', { class: 'mut' }, 'INTEG starts empty. Add your first topic below, or paste a list.')),
      h('div', { class: 'trk-add' }, topicSelect, addFromSyllabus),
      h('details', { class: 'more' }, h('summary', {}, 'Add a custom topic'), h('div', { class: 'trk-add' }, customTopicInp, addCustomBtn)),
      h('details', { class: 'more', style: 'margin-top:8px' }, h('summary', {}, 'Paste many topics at once'), h('div', { class: 'trk-paste' }, pasteTa, h('button', { onclick: doPaste }, 'Add these topics'))));
  };

  const typeFor = a => types.find(t => t.id === a.typeId) || {};
  const isQuiz = a => typeFor(a).activity === 'Quiz' || /quiz/i.test(typeFor(a).name || '');
  const quizResults = subject => assess.filter(a => !a.removedAt && trackOf(a) === 'integ' && a.subject === subject && isQuiz(a))
    .map(a => ({ ...a, score: scoreMap.get(a.id) })).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const errorReason = a => {
    const [id, count] = Object.entries(a.errorCounts || {}).map(([k, n]) => [k, Number(n) || 0]).sort((x, y) => y[1] - x[1])[0] || [];
    return count > 0 ? `${(cats.find(c => c.id === id) || { name: 'Other error' }).name} (${count})` : '—';
  };
  const weakestTopic = a => {
    const rowsFor = aRows.filter(r => r.assessmentId === a.id).map(r => ({ row: r, score: overall([r]).score }))
      .filter(x => Number.isFinite(x.score)).sort((x, y) => x.score - y.score);
    if (rowsFor.length) return (nodes.find(n => n.id === rowsFor[0].row.groupId) || { name: 'Topic' }).name;
    const open = topicsOf(a.subject).slice().sort((x, y) => x.score - y.score);
    return open.length ? `${open[0].name} · tracker` : '—';
  };
  const quizLink = subject => {
    const t = types.find(x => x.activity === 'Quiz' && x.enabled !== false) || types.find(x => /quiz/i.test(x.name || '') && x.enabled !== false);
    return `#/assessments?new=1&subj=${encodeURIComponent(subject)}&track=integ${t ? `&typeId=${encodeURIComponent(t.id)}` : ''}`;
  };
  const quizTable = subject => {
    const list = quizResults(subject); let previous = null;
    const body = list.map(a => {
      const before = previous, score = a.score;
      if (Number.isFinite(score)) previous = score;
      return h('tr', {}, h('td', {}, a.date || '—'), h('td', {}, a.name || typeName(a.typeId)),
        h('td', {}, score == null ? (a.scheduled ? 'Scheduled' : '—') : fmt(score) + '%'),
        h('td', { class: score != null && before != null ? (score >= before ? 'dash-up' : 'dash-down') : 'mut' }, score != null && before != null ? `${score - before > 0 ? '+' : ''}${fmt(score - before)}%` : '—'),
        h('td', {}, weakestTopic(a)), h('td', {}, errorReason(a)));
    });
    return h('section', { class: 'panel dash-quiz' },
      h('div', { class: 'hrow1', style: 'justify-content:space-between;margin:0 0 8px' }, h('h2', {}, `${subject} quiz log`), h('a', { class: 'btnlink', href: quizLink(subject) }, '+ Log quiz')),
      h('p', { class: 'mut', style: 'margin:0 0 8px' }, 'Scores and topic rows come from the shared Results records. If a quiz has no topic breakdown, its weakest topic falls back to the lowest tracker score.'),
      list.length ? h('div', { class: 'table-scroll' }, h('table', { class: 'integ-table dash-table' },
        h('thead', {}, h('tr', {}, ['Date', 'Quiz', 'Score', 'Change', 'Weakest topic', 'Main error'].map(x => h('th', {}, x)))), h('tbody', {}, ...body)))
        : h('p', { class: 'mut' }, 'No INTEG quizzes logged for this subject yet.'));
  };
  const sparkline = values => {
    if (!values.length) return h('span', { class: 'mut' }, '—');
    const shown = values.slice(-8), x = i => shown.length < 2 ? 50 : 4 + i * 92 / (shown.length - 1), y = v => 28 - Math.max(0, Math.min(100, v)) * .24;
    const pts = shown.map((v, i) => `${x(i)},${y(v)}`).join(' ');
    return h('svg', { class: 'dash-spark', viewBox: '0 0 100 32', role: 'img', 'aria-label': 'Quiz trend; dashed line is 75 percent' },
      h('line', { x1: 2, x2: 98, y1: y(75), y2: y(75), class: 'dash-pass' }),
      shown.length > 1 ? h('polyline', { points: pts, class: 'dash-trend' }) : null,
      ...shown.map((v, i) => h('circle', { cx: x(i), cy: y(v), r: 1.8, class: 'dash-dot' })));
  };
  const focusFor = (subject, coverage, quizzes) => {
    const phases = phasesFor(phCfg, subject), mean = phases.length ? phases.reduce((a, p) => a + (coverage[p.id] || 0), 0) / phases.length : 0;
    const behind = phases.filter(p => mean - (coverage[p.id] || 0) > 15);
    const byId = id => behind.find(p => p.id === id);
    const weakQuiz = quizzes.map(a => a.score).filter(Number.isFinite).sort((a, b) => a - b)[0];
    let p = byId('drills');
    if (p) return { text: `${p.name} behind · ${Math.round(coverage[p.id] || 0)}% covered`, tone: 'warn' };
    if (weakQuiz != null && weakQuiz < 75) return { text: `Weakest quiz · ${fmt(weakQuiz)}%${quizzes.length ? ` · ${errorReason(quizzes.filter(a => a.score === weakQuiz).at(-1))}` : ''}`, tone: 'bad' };
    p = byId('theory');
    if (p) return { text: `${p.name} behind · ${Math.round(coverage[p.id] || 0)}% covered`, tone: 'warn' };
    p = byId('notes');
    if (p) return { text: `${p.name} behind · ${Math.round(coverage[p.id] || 0)}% covered`, tone: 'warn' };
    if (behind.length) { p = behind[0]; return { text: `${p.name} behind · ${Math.round(coverage[p.id] || 0)}% covered`, tone: 'warn' }; }
    return { text: 'On track', tone: 'ok' };
  };
  const dashboardPanel = () => {
    const rows = SUBJECTS.map(subject => {
      const topics = topicsOf(subject), phases = phasesFor(phCfg, subject), sum = summarize(topics.map(t => t.id), progress, localISO(), 14, phases);
      const coverage = Object.fromEntries(Object.entries(sum.phases).map(([id, item]) => [id, item.pct]));
      const quizzes = quizResults(subject), scored = quizzes.filter(a => Number.isFinite(a.score)), average = typeAverage(scored.map(a => a.score));
      const latest = scored.at(-1), previous = scored.at(-2), delta = latest && previous ? latest.score - previous.score : null;
      const focus = !topics.length || !quizzes.some(a => Number.isFinite(a.score))
        ? { text: !topics.length ? 'Add topics to begin' : 'No quiz scores yet', tone: 'muted' }
        : focusFor(subject, coverage, quizzes);
      const mastery = subjectMastery(topics);
      return h('tr', {}, h('th', { scope: 'row' }, h('button', { class: 'dash-subject', onclick: () => { S.subj = subject; setSubj(subject); draw(); } }, subject)),
        h('td', {}, mastery == null ? '—' : `${fmt(mastery)}%`),
        h('td', {}, average.avg == null ? '—' : `${fmt(average.avg)}%`),
        h('td', { class: delta == null ? 'mut' : delta >= 0 ? 'dash-up' : 'dash-down' }, delta == null ? '—' : `${delta > 0 ? '+' : ''}${fmt(delta)}%`),
        h('td', {}, sparkline(scored.map(a => a.score))), h('td', {}, h('span', { class: 'dash-focus ' + focus.tone }, focus.text)));
    });
    return h('section', { class: 'panel dash-panel' },
      h('div', { class: 'hrow1', style: 'justify-content:space-between;margin:0 0 4px' }, h('h2', {}, 'Master Subject Dashboard'), h('span', { class: 'mut' }, 'INTEG · pass mark 75%')),
      h('p', { class: 'mut', style: 'margin:0 0 8px' }, 'Mastery comes from the editable topic tracker. Quiz average and trend use scored INTEG quizzes. Phase alerts trigger when coverage trails the subject’s average phase coverage by more than 15 points.'),
      h('div', { class: 'table-scroll' }, h('table', { class: 'integ-table dash-table' },
        h('thead', {}, h('tr', {}, ['Subject', 'Tracker mastery', 'Quiz average', 'Last change', 'Quiz trend', 'Focus'].map(x => h('th', {}, x)))), h('tbody', {}, ...rows))),
      quizTable(S.subj));
  };

  // ---- Results: quizzes stay on the dashboard; this is the shared exam and drill log ----
  const resultsPanel = () => {
    const list = integList(), examsDrills = list.filter(a => ['Mock exam', 'Problem drill'].includes(typeFor(a).activity));
    const other = list.filter(a => !['Mock exam', 'Problem drill'].includes(typeFor(a).activity) && !isQuiz(a));
    const all = typeAverage(list.map(a => a.score));
    const newLink = `#/assessments?new=1&subj=${encodeURIComponent(S.subj)}&track=integ`;
    const perType = types.map(t => ({ t, ...typeAverage(list.filter(a => a.typeId === t.id).map(a => a.score)) })).filter(x => x.n);
    const table = rows => h('div', { class: 'table-scroll' }, h('table', { class: 'integ-table dash-table' },
      h('thead', {}, h('tr', {}, ['Date', 'Name', 'Type', 'Attempt', 'Score', 'Main error'].map(x => h('th', {}, x)))),
      h('tbody', {}, ...rows.map(a => h('tr', {}, h('td', {}, a.date), h('td', {}, a.name), h('td', {}, typeName(a.typeId)),
        h('td', {}, a.attemptKind === 'repeat' ? `Repeat #${a.attemptNo}` : 'First'),
        h('td', {}, a.score == null ? (a.scheduled ? 'Scheduled' : '—') : fmt(a.score) + '%'), h('td', {}, errorReason(a)))))));
    return h('section', { class: 'panel' },
      h('h2', {}, 'Exam & Drill Log · ' + S.subj),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'INTEG assessments are stored once and also appear in Assessment History. Quiz scores feed the dashboard; exam and drill entries are listed here.'),
      h('div', { class: 'tool' }, h('a', { class: 'btnlink', href: newLink }, '+ Log an INTEG result'), h('a', { class: 'btnlink', href: '#/assessments' }, 'Assessment History'), h('span', { class: 'mut' }, `${list.length} result(s)`)),
      h('h3', {}, 'Exams and drills'), examsDrills.length ? table(examsDrills) : h('p', { class: 'mut' }, 'No INTEG exams or drills logged yet.'),
      other.length ? h('details', { class: 'more' }, h('summary', {}, `Other INTEG results (${other.length})`), table(other)) : null,
      perType.length ? h('div', { class: 'integ-cards' }, ...perType.map(x => card(x.t.name, fmt(x.avg) + '%', `${x.n} result(s) · average`))) : null,
      all.n ? h('p', { class: 'mut' }, `All ${S.subj} INTEG results: average ${fmt(all.avg)}%. This is evidence, not a grade: the grade uses the weights above.`) : null);
  };

  // ---- class schedule ----
  const classPanel = () => {
    const form = { subject: S.subj, day: 1, start: '08:00', end: '10:00', room: '' };
    const termStart = h('input', { type: 'date', value: term.start, 'aria-label': 'Term start' });
    const termEnd = h('input', { type: 'date', value: term.end, 'aria-label': 'Term end' });
    const saveTerm = () => {
      const a = termStart.value, b = termEnd.value;
      if ((a && !isDate(a)) || (b && !isDate(b)) || (a && b && b < a)) { toast('Enter valid term dates, with the end on or after the start.', 'err'); draw(); return; }
      run(() => db.put('settings', { key: 'integTerm', start: a, end: b }), 'save INTEG term');
    };
    termStart.addEventListener('change', saveTerm);
    termEnd.addEventListener('change', saveTerm);
    const subj = h('select', { 'aria-label': 'Class subject' }, SUBJECTS.map(s => h('option', { value: s, selected: s === form.subject }, s)));
    const day = h('select', { 'aria-label': 'Class day' }, WEEK_ORDER.map(d => h('option', { value: d, selected: d === form.day }, DAY_NAMES[d])));
    const start = h('input', { type: 'time', value: form.start, 'aria-label': 'Class start' });
    const end = h('input', { type: 'time', value: form.end, 'aria-label': 'Class end' });
    const room = h('input', { type: 'text', value: form.room, placeholder: 'Room or link', 'aria-label': 'Room' });
    [subj, day, start, end, room].forEach(el => el.addEventListener('change', () => {
      form.subject = subj.value; form.day = Number(day.value); form.start = start.value; form.end = end.value; form.room = room.value;
    }));
    const add = () => {
      const c = { subject: subj.value, day: Number(day.value), start: start.value, end: end.value, room: room.value.trim() };
      Object.assign(form, c);
      if (!validClass(c)) { toast('Check the day and times. The end must be after the start.', 'err'); return; }
      const clash = classes.find(x => overlap(x, c));
      if (clash) { toast(`This overlaps ${clash.subject} (${clash.start}–${clash.end}).`, 'err'); return; }
      run(() => db.put('classes', { ...c, id: uid(), createdAt: new Date().toISOString() }), 'add class');
    };
    const list = classesByDay(classes);
    const tbl = h('table', { class: 'integ-table cls' },
      h('tr', {}, ['Day', 'Subject', 'Time', 'Hours', 'Room', ''].map(x => h('th', {}, x))),
      ...list.map(c => h('tr', {}, h('td', {}, DAY_NAMES[c.day]), h('td', {}, c.subject), h('td', {}, `${c.start}–${c.end}`), h('td', {}, hrs(hoursOf(c))), h('td', { class: 'mut' }, c.room || '–'),
        h('td', {}, h('button', { 'aria-label': 'Remove class', onclick: () => { if (confirm('Remove this class?')) run(() => db.del('classes', c.id), 'remove class'); } }, '×')))));
    return h('section', { class: 'panel' },
      h('h2', {}, 'Class schedule'),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'One class repeats every week inside the term. Classes are fixed busy time: they use hours but do not count as study time.'),
      h('div', { class: 'planner-fields' }, h('label', {}, 'Term start', termStart), h('label', {}, 'Term end', termEnd)),
      h('div', { class: 'planner-fields' }, h('label', {}, 'Subject', subj), h('label', {}, 'Day', day), h('label', {}, 'Start', start), h('label', {}, 'End', end), h('label', {}, 'Room', room),
        h('button', { onclick: add }, '+ Add class')),
      list.length ? h('div', { class: 'table-scroll' }, tbl) : h('p', { class: 'mut' }, 'No classes yet. Add the weekly schedule for each subject.'),
      h('div', { class: 'integ-cards' }, ...SUBJECTS.map(s => card(s, hrs(weeklyHours(classes, s)), 'per week'))));
  };


  // The INTEG plan lives in the Planner now, not here. These helpers still feed the tracker and results.
  const topicsOf = id => integTopics(nodes, progress, id, phasesFor(phCfg, id), localISO());

  // ---- month calendar: tasks, assessments, classes and term dates ----
  const shiftMonth = (month, delta) => { const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const saveScore = (a, value) => {
    const pct = Number(value);
    if (!(pct >= 0 && pct <= 100)) { toast('Enter a score from 0 to 100.', 'err'); return; }
    run(async () => {
      await db.put('assessments', { ...a, scheduled: false, updatedAt: new Date().toISOString() });
      await db.put('assessmentRows', { id: a.id + '|cal', assessmentId: a.id, groupId: '', mode: 'pct', pct, correct: '', total: '', unanswered: '' });
    }, 'score calendar event');
  };
  const calPanel = () => {
    const today = localISO(), month = S.calMonth;
    const first = month + '-01', lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
    const off = (new Date(first + 'T00:00:00').getDay() + 6) % 7;
    const start = addDays(first, -off), end = addDays(start, 41);
    const scope = S.calScope, inScope = kind => scope === 'all' || kind === scope;
    const by = new Map();
    const add = (date, e) => { if (!date) return; (by.get(date) || by.set(date, []).get(date)).push(e); };
    for (const t of tasks.map(x => normTask(x))) if (!t.removedAt && t.due && inScope(t.kind)) add(t.due, { type: 'task', t });
    for (const a of assess) if (!a.removedAt && trackOf(a) === 'integ' && (scope === 'all' || scope === 'integ')) add(a.date, { type: 'assess', a });
    for (const c of classEntries(classes, start, end, term)) if (scope === 'all' || scope === 'integ') add(c.date, { type: 'class', c });
    if (term.start) add(term.start, { type: 'term', title: 'Term starts' });
    if (term.end) add(term.end, { type: 'term', title: 'Term ends' });
    if (exam && scope !== 'integ') add(exam, { type: 'exam', title: 'CPALE exam' });
    const label = e => e.type === 'task' ? e.t.title : e.type === 'assess' ? e.a.name : e.type === 'class' ? `${e.c.subject} class` : e.title;
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const date = addDays(start, i), list = by.get(date) || [];
      cells.push(h('button', { type: 'button', class: 'integ-cell' + (date.slice(0, 7) !== month ? ' out' : '') + (date === today ? ' today' : '') + (date === S.calDay ? ' sel' : ''), onclick: () => { S.calDay = date; draw(); }, title: list.map(label).join(' · ') || date },
        h('span', { class: 'd' }, String(Number(date.slice(8, 10)))),
        list.length ? h('span', { class: 'n' }, String(list.length)) : null,
        h('span', { class: 'dots' }, ...list.slice(0, 4).map(e => h('i', { class: 'dot ' + e.type })))));
    }
    const dayList = by.get(S.calDay) || [];
    const items = dayList.map(e => {
      if (e.type === 'task') {
        const t = e.t, box = h('input', { type: 'checkbox', checked: t.done, 'aria-label': 'Done: ' + t.title });
        box.addEventListener('change', () => run(() => db.put('tasks', { ...t, done: box.checked }), 'task done'));
        return h('div', { class: 'integ-cal-item' }, box, h('span', {}, t.title), h('span', { class: 'mut' }, t.subject || '–'));
      }
      if (e.type === 'assess') {
        const a = e.a, sc = scoreMap.get(a.id);
        if (sc != null) return h('div', { class: 'integ-cal-item' }, h('span', {}, a.name), h('span', { class: 'mut' }, typeName(a.typeId)), h('b', {}, fmt(sc) + '%'));
        const inp = h('input', { type: 'number', min: 0, max: 100, step: 0.01, placeholder: 'score %', 'aria-label': 'Score for ' + a.name, style: 'width:86px' });
        return h('div', { class: 'integ-cal-item' }, h('span', {}, a.name), h('span', { class: 'mut' }, typeName(a.typeId)), inp, h('button', { onclick: () => saveScore(a, inp.value) }, 'Save'));
      }
      if (e.type === 'class') return h('div', { class: 'integ-cal-item' }, h('span', {}, `${e.c.start}–${e.c.end} ${e.c.subject}`), h('span', { class: 'mut' }, e.c.room || 'Class'));
      return h('div', { class: 'integ-cal-item' }, h('span', {}, e.title), h('span', { class: 'mut' }, 'Date'));
    });
    const unscheduled = tasks.map(x => normTask(x)).filter(t => !t.removedAt && !t.due && t.kind === 'integ' && !t.done);
    const nav = h('div', { class: 'calendar-filters' },
      h('button', { onclick: () => { S.calMonth = shiftMonth(month, -1); S.calDay = S.calMonth + '-01'; draw(); } }, '←'),
      h('strong', { style: 'min-width:74px;text-align:center' }, month),
      h('button', { onclick: () => { S.calMonth = shiftMonth(month, 1); S.calDay = S.calMonth + '-01'; draw(); } }, '→'),
      h('button', { onclick: () => { S.calMonth = today.slice(0, 7); S.calDay = today; draw(); } }, 'Today'),
      h('span', { style: 'flex:1' }),
      ...['integ', 'cpale', 'all'].map(k => h('button', { class: scope === k ? 'on' : '', onclick: () => { S.calScope = k; draw(); } }, k === 'integ' ? 'INTEG' : k === 'cpale' ? 'CPALE' : 'All')));
    return h('section', { class: 'panel' },
      h('h2', {}, 'INTEG calendar'),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'Tasks, assessments, class times and term dates in one month. A tick here is the same tick as on the To-do tab and the Tasks page.'),
      nav,
      h('div', { class: 'integ-month' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => h('div', { class: 'integ-dow' }, d)), ...cells),
      h('div', { class: 'integ-cal-daylist' }, h('h3', {}, new Date(S.calDay + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })),
        items.length ? items : h('p', { class: 'mut' }, 'Nothing on this day.')),
      unscheduled.length ? h('div', { class: 'integ-unscheduled' }, h('strong', {}, `Unscheduled (${unscheduled.length})`), ...unscheduled.map(t => h('span', { class: 'chip2' }, t.title))) : null,
      h('div', { class: 'tool' }, h('a', { class: 'btnlink', href: '#/calendar' }, 'CPALE calendar'), h('a', { class: 'btnlink', href: '#/tasks' }, 'All tasks')));
  };

  // ---- to-do: INTEG-only view of the shared tasks store ----
  const todoPanel = () => {
    const today = localISO(), weekEnd = addDays(today, 7);
    const mine = tasks.map(t => normTask(t)).filter(t => t.kind === 'integ');
    const open = mine.filter(t => !t.done);
    const groups = [
      ['Overdue', open.filter(t => t.due && t.due < today)],
      ['Today', open.filter(t => t.due === today)],
      ['This week', open.filter(t => t.due && t.due > today && t.due <= weekEnd)],
      ['Later', open.filter(t => !t.due || t.due > weekEnd)]
    ];
    const done = mine.filter(t => t.done);
    const f = { subject: S.subj, due: today };
    const title = h('input', { type: 'text', placeholder: 'INTEG task', 'aria-label': 'INTEG task title' });
    const subj = h('select', { 'aria-label': 'Task subject' }, SUBJECTS.map(s => h('option', { value: s, selected: s === f.subject }, s)));
    subj.addEventListener('change', () => { f.subject = subj.value; });
    const due = h('input', { type: 'date', value: today, 'aria-label': 'Task due date' });
    due.addEventListener('change', () => { f.due = due.value; });
    const add = () => {
      const t = title.value.trim();
      if (!t) { toast('Give the task a title.', 'err'); return; }
      if (due.value && !isDate(due.value)) { toast('Enter a valid task due date.', 'err'); return; }
      run(() => db.put('tasks', normTask({ ...f, title: t, due: due.value, kind: 'integ', id: uid(), createdAt: new Date().toISOString() })), 'add integ task');
    };
    title.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
    const row = (t, isDone = false) => {
      const box = h('input', { type: 'checkbox', checked: isDone, 'aria-label': 'Done: ' + t.title });
      box.addEventListener('change', () => run(() => db.put('tasks', { ...t, done: box.checked }), 'integ task done'));
      return h('div', { class: 'todo-row' + (isDone ? ' todo-done' : '') },
        box, h('span', { class: 'todo-title' }, t.title), h('span', { class: 'mut' }, t.subject || '–'),
        h('span', { class: 'mut' }, t.due ? t.due.slice(5) : 'no date'),
        h('button', { 'aria-label': 'Remove task', onclick: () => { if (confirm(`Remove "${t.title}"?`)) run(() => db.del('tasks', t.id), 'remove integ task'); } }, '×'));
    };
    return h('section', { class: 'panel' },
      h('h2', {}, 'INTEG to-do'),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'One list for INTEG work. It is the same task store as the Tasks page and the Calendar, so a tick here is a tick there.'),
      h('div', { class: 'task-form' }, title, subj, due, h('button', { class: 'btn-primary', onclick: add }, '+ Add task')),
      ...groups.map(([label, list]) => h('section', { class: 'todo-group' },
        h('div', { class: 'todo-head' }, h('strong', {}, label), h('span', { class: 'mut' }, `${list.length}`)),
        list.length ? list.map(t => row(t)) : h('p', { class: 'mut' }, 'Nothing here.'))),
      done.length ? h('details', { class: 'more', style: 'margin-top:8px' }, h('summary', {}, `Done (${done.length})`), done.map(t => row(t, true))) : null,
      h('div', { class: 'tool' }, h('a', { class: 'btnlink', href: '#/tasks' }, 'All tasks'), h('a', { class: 'btnlink', href: '#/calendar' }, 'Calendar')));
  };

  // ---- week: classes first, then the free hours ----
  const weekPanel = () => {
    const today = localISO(), days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
    return h('section', { class: 'panel' },
      h('h2', {}, 'INTEG week'),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'Classes come first. The rest is free hours for INTEG work. Tasks are shared with the Tasks page and the Calendar.'),
      h('div', { class: 'integ-week' }, ...days.map(date => {
        const dow = new Date(date + 'T00:00:00').getDay();
        const cls = classes.filter(c => Number(c.day) === dow && inTerm(date, term));
        const cm = classHoursOn(date, classes, term), free = freeHours(plan, date, classes, term);
        const dueTasks = tasks.filter(t => !t.removedAt && !t.done && t.kind === 'integ' && t.due === date);
        return h('div', { class: 'integ-week-row' },
          h('div', { class: 'integ-week-day' }, h('b', {}, `${DAY_NAMES[dow]} ${date.slice(5)}`), h('span', {}, `${free.toFixed(1)} h free${cm ? ` · ${cm.toFixed(1)} h class` : ''}`)),
          h('div', { class: 'integ-week-body' },
            ...cls.map(c => h('div', { class: 'mut' }, `${c.start}–${c.end} ${c.subject}${c.room ? ' · ' + c.room : ''}`)),
            ...dueTasks.map(tk => h('div', {}, '☐ ' + tk.title)),
            !cls.length && !dueTasks.length ? h('div', { class: 'mut' }, 'No class or task.') : null));
      })),
      h('div', { class: 'tool' }, h('a', { class: 'btnlink', href: '#/tasks' }, 'All tasks'), h('a', { class: 'btnlink', href: '#/planner' }, 'CPALE planner'), h('a', { class: 'btnlink', href: '#/calendar' }, 'Calendar')));
  };

  const draw = () => {
    root.replaceChildren(...[
      h('header', { class: 'planner-header' }, h('h1', {}, 'INTEG'), h('p', {}, 'BSA Integrated Review: topics, grades, results and class schedule. Tasks, the calendar and the planner are in WORKSPACE.')),
      h('div', { class: 'tabs' }, [['dashboard', 'Dashboard'], ['grades', 'Grade calculator'], ['tracker', 'Tracker'], ['results', 'Results'], ['classes', 'Class schedule']].map(([k, l]) => h('button', { class: S.tab === k ? 'on' : '', onclick: () => { S.tab = k; draw(); } }, l))),
      ['dashboard', 'grades', 'tracker', 'results'].includes(S.tab) ? h('div', { class: 'tabs' }, SUBJECTS.map(id => h('button', { class: id === S.subj ? 'on' : '', onclick: () => { S.subj = id; setSubj(id); draw(); } }, id))) : null,
      S.tab === 'dashboard' ? dashboardPanel() : S.tab === 'grades' ? gradePanel() : S.tab === 'tracker' ? trackerPanel() : S.tab === 'results' ? resultsPanel() : classPanel()
    ].filter(Boolean));
  };
  try {
    await load();
    if (S.recallTopicId) {
      const draft = recalls.find(r => r.id === `draft:${S.recallTopicId}`);
      S.recallText = draft?.response || '';
      if (!topicNodes().some(n => n.id === S.recallTopicId)) S.recallTopicId = '';
    }
    draw();
  } catch (e) { report(e, 'integ'); }
}
