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
import { addCalendarDays, nextDueDate, pullDueBeforeAssessment, dueStatus } from './recall.js';

const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const fmt = n => (n == null || !Number.isFinite(n) ? '–' : (Math.round(n * 100) / 100).toFixed(2));
const hrs = n => (Math.round(n * 10) / 10) + ' h';

export async function integPage(root) {
  const query = new URLSearchParams((location.hash.split('?')[1] || ''));
  const S = { tab: query.get('tab') || 'dashboard', subj: query.get('subj') || getSubj(), calMonth: localISO().slice(0, 7), calDay: localISO(), calScope: 'integ', horizon: 7, preview: null, filter: 'all', q: '', refocus: false, recallTopicId: query.get('recall') || '', recallText: '', recallSubmitted: false };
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
  const dueForTopic = id => {
    const done = completedRecalls(id), stored = done.at(-1)?.nextDue || '';
    return stored ? pullDueBeforeAssessment(stored, topicAssessmentEvents(id), id, localISO(), done.at(-1)?.completedAt || localISO()) : '';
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
  const finishRecall = async rating => {
    const topic = topicNodes().find(n => n.id === S.recallTopicId); if (!topic) return;
    const history = completedRecalls(topic.id), attemptNo = history.length + 1, completedAt = localISO();
    const topicRows = aRows.filter(r => {
      const a = assess.find(x => x.id === r.assessmentId), type = types.find(x => x.id === (a || {}).typeId) || {};
      const evidenceType = type.activity === 'Quiz' || /quiz|exam|test|preboard/i.test(`${type.name || ''} ${a?.name || ''}`);
      return a && evidenceType && trackOf(a) === 'integ' && a.subject === topic.subject && r.groupId === topic.id && r.mode !== 'pct'
        && isDate(a.date) && a.date >= addCalendarDays(completedAt, -30);
    });
    const quizTotal = topicRows.reduce((sum, r) => sum + Number(r.total || 0), 0), quizAnswered = topicRows.reduce((sum, r) => sum + Number(r.total || 0) - Number(r.unanswered || 0), 0), quizCorrect = topicRows.reduce((sum, r) => sum + Number(r.correct || 0), 0);
    const quizAccuracy = quizTotal >= 5 && quizAnswered ? 100 * quizCorrect / quizAnswered : null;
    const trackerMastery = scoreOf(progress[topic.id] || {}, phasesFor(phCfg, topic.subject));
    const nextDue = nextDueDate({ completedAt, attemptNo, rating, trackerMastery, quizAccuracy });
    const rec = { id: uid(), topicId: topic.id, subject: topic.subject, topicName: topic.name, status: 'completed', attemptNo, response: S.recallText.trim(), rating, completedAt, createdAt: nowISO(), nextDue, evidence: { trackerMastery, quizAccuracy, quizQuestions: quizTotal } };
    await db.put('recalls', rec); await db.del('recalls', `draft:${topic.id}`);
    S.recallTopicId = ''; S.recallText = ''; S.recallSubmitted = false;
    await load(); toast(`Recall saved · next due ${nextDue}`); draw();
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
      const cells = [h('th', { scope: 'row', class: 'tp' }, h('div', { class: 'tp-box' }, name, h('button', { class: 'trk-x', 'aria-label': 'Remove ' + t.name, title: 'Remove topic', onclick: () => removeTopic(t) }, '×'))),
        ...ph.map(tick), h('td', { class: 'addc' }),
        h('td', {}, h('div', { class: 'prog' }, h('div', { class: 'bar' }, h('i', { class: sc >= 100 ? 'ok' : '', style: `width:${sc}%` })), h('b', {}, Math.round(sc) + '%'))),
        h('td', {}, h('div', { class: 'recall-action' }, recallBtn, due ? h('small', { class: dueState === 'overdue' ? 'recall-overdue' : dueState === 'due' ? 'recall-due' : 'mut' }, `${dueState === 'overdue' ? 'Overdue' : dueState === 'due' ? 'Due today' : 'Next'} · ${due}`) : h('small', { class: 'mut' }, topicRecalls(t.id).some(r => r.status === 'draft') ? 'Draft saved' : 'Not scheduled')) )];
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
        if (!S.recallText.trim()) { toast('Write what you remember before submitting.', 'err'); return; }
        try { await saveRecallDraft(); S.recallSubmitted = true; draw(); } catch (e) { report(e, 'submit recall'); }
      } }, 'Submit recall');
      const ratings = [['forgot', 'Forgot'], ['partly', 'Partly remembered'], ['got-it', 'Got it']];
      return h('section', { class: 'panel recall-panel', style: 'margin-bottom:10px' },
        h('div', { class: 'hrow1', style: 'justify-content:space-between' }, h('h2', {}, 'Recall · ' + activeRecallTopic.name), h('button', { onclick: () => { S.recallTopicId = ''; S.recallSubmitted = false; draw(); } }, 'Close')),
        h('p', { class: 'mut' }, 'Write what you can remember without opening your notes. Your draft is saved on this device.'),
        textarea,
        S.recallSubmitted
          ? h('div', { class: 'recall-rate' }, h('p', {}, 'Now rate how much you remembered. Reference-note reading and AI comparison are not included in this release.'), ...ratings.map(([v, label]) => h('button', { class: 'chip2', onclick: () => finishRecall(v).catch(e => report(e, 'finish recall')) }, label)))
          : h('div', { class: 'tool' }, submit),
        history.length ? h('details', { class: 'more' }, h('summary', {}, `Past recalls (${history.length})`), ...history.slice().reverse().slice(0, 5).map(r => h('article', { class: 'recall-history' },
          h('b', {}, `${r.completedAt} · ${r.rating === 'got-it' ? 'Got it' : r.rating === 'partly' ? 'Partly remembered' : 'Forgot'}`),
          h('p', {}, r.response), h('small', { class: 'mut' }, r.nextDue ? `Next due ${r.nextDue}` : 'No next date')))) : null,
        topicRecalls(activeRecallTopic.id).length ? h('button', { class: 'danger', onclick: () => deleteRecallHistory(activeRecallTopic) }, 'Delete this topic’s recall history') : null);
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

  // ---- planner: INTEG hours first, CPALE floor kept. Built from the tracker's topics; every suggestion is editable. ----
  const subjectAvg = id => typeAverage(assess.filter(a => !a.removedAt && trackOf(a) === 'integ' && a.subject === id).map(a => scoreMap.get(a.id))).avg;
  const today0 = () => localISO();
  const topicsOf = id => integTopics(nodes, progress, id, phasesFor(phCfg, id), today0());
  // Ranking score: the tracker's weighted mastery when the subject has topics, else the average of logged results.
  const subjectScore = id => { const m = subjectMastery(topicsOf(id)); return m != null ? m : subjectAvg(id); };
  const saveIp = patch => { S.preview = null; run(async () => { await db.put('settings', { key: 'integPlan', ...ip, ...patch }); }, 'integ plan'); };
  const plannerPanel = () => {
    const today = localISO(), horizon = S.horizon;
    const scores = Object.fromEntries(SUBJECTS.map(id => [id, subjectScore(id)]));
    const ranked = rankSubjects({ subjects: SUBJECTS, scores, mode: ip.mode, order: ip.order });
    const order = [...ip.order.filter(id => SUBJECTS.includes(id)), ...SUBJECTS.filter(id => !ip.order.includes(id))];
    const endDay = addDays(today, horizon - 1), inWindow = i => i.date >= today && i.date <= endDay;
    const topicsBySubject = Object.fromEntries(SUBJECTS.map(id => [id, topicsOf(id)]));
    // Items you edited or ticked are kept: a new suggestion never overwrites them.
    const gen = () => { S.preview = buildIntegPlan({ start: today, horizon, cfg: plan, classes, term, subjects: SUBJECTS, scores, order, mode: ip.mode, cpalePlan: cpaleItems, now: new Date().toISOString(), topicsBySubject, keep: ip.items.filter(i => inWindow(i) && (i.manual || i.done)) }); draw(); };
    const accept = () => run(async () => {
      const keepOld = ip.items.filter(i => !inWindow(i) || i.manual || i.done);
      await db.put('settings', { key: 'integPlan', ...ip, items: [...keepOld, ...S.preview.items] }); S.preview = null; toast('INTEG plan saved');
    }, 'save integ plan');
    const move = (i, delta) => { const a = [...order]; const j = i + delta; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; saveIp({ order: a }); };
    const saved = ip.items.filter(inWindow).sort((a, b) => a.date.localeCompare(b.date) || a.subject.localeCompare(b.subject));
    // One editor for a suggested or saved item: subject, minutes and topics can all be overridden by hand.
    const editor = (i, apply) => {
      const n = Math.min(4, Math.max(1, Math.round(i.minutes / 30)));
      const subj = h('select', { 'aria-label': 'Subject for ' + i.date }, SUBJECTS.map(id => h('option', { value: id, selected: id === i.subject }, id)));
      subj.addEventListener('change', () => apply({ subject: subj.value, topics: pickTopics(topicsOf(subj.value), n).map(t => ({ id: t.id, name: t.name })), manual: true }));
      const min = h('input', { type: 'number', min: 5, step: 5, value: String(i.minutes), style: 'width:70px', 'aria-label': 'Minutes for ' + i.date });
      min.addEventListener('change', () => { const v = Math.round(Number(min.value) / 5) * 5; if (!(v >= 5)) { toast('Minutes must be at least 5.', 'err'); draw(); return; } apply({ minutes: v, manual: true }); });
      const have = new Set((i.topics || []).map(t => t.id));
      const addable = topicsOf(i.subject).filter(t => !have.has(t.id));
      const add = h('select', { 'aria-label': 'Add a topic to ' + i.date }, h('option', { value: '' }, '+ topic'), addable.map(t => h('option', { value: t.id }, `${t.name} · ${Math.round(t.score)}%`)));
      add.addEventListener('change', () => { const t = addable.find(x => x.id === add.value); if (t) apply({ topics: [...(i.topics || []), { id: t.id, name: t.name }], manual: true }); });
      const chips = (i.topics || []).map(t => h('span', { class: 'chip2' }, t.name + ' ',
        h('button', { class: 'trk-x', 'aria-label': 'Remove topic ' + t.name, onclick: () => apply({ topics: i.topics.filter(x => x.id !== t.id), manual: true }) }, '×')));
      return h('div', { class: 'plan-edit' }, h('div', { class: 'tool', style: 'margin:0' }, subj, min, h('span', { class: 'mut' }, 'min'), i.manual ? h('span', { class: 'trk-flag', title: 'You edited this. A new suggestion will not overwrite it.' }, 'edited') : null),
        h('div', { class: 'plan-topics' }, chips.length ? chips : h('span', { class: 'mut' }, 'No open topic. Add one, or add topics in the Tracker.'), addable.length ? add : null));
    };
    const patchSaved = (id, patch) => run(async () => { await db.put('settings', { key: 'integPlan', ...ip, items: ip.items.map(x => (x.id === id ? { ...x, ...patch } : x)) }); }, 'integ plan item');
    const patchPreview = (id, patch) => { S.preview = { ...S.preview, items: S.preview.items.map(x => (x.id === id ? { ...x, ...patch } : x)) }; draw(); };
    const noteOf = i => encodeURIComponent(i.subject + ' INTEG study' + ((i.topics || []).length ? ': ' + i.topics.map(t => t.name).join(', ') : ''));
    const itemRow = i => {
      const box = h('input', { type: 'checkbox', checked: !!i.done, 'aria-label': 'Done: ' + i.subject });
      box.addEventListener('change', () => patchSaved(i.id, { done: box.checked }));
      return h('div', { class: 'plan-item' }, box, h('span', {}, i.date.slice(5)), editor(i, p => patchSaved(i.id, p)),
        h('a', { class: 'btnlink', href: `#/study?track=integ&subj=${encodeURIComponent(i.subject)}&note=${noteOf(i)}` }, 'Start'),
        h('button', { 'aria-label': 'Remove plan item', onclick: () => run(async () => { await db.put('settings', { key: 'integPlan', ...ip, items: ip.items.filter(x => x.id !== i.id) }); }, 'remove integ plan item') }, '×'));
    };
    const pv = S.preview;
    const pvRow = d => {
      const it = pv.items.find(x => x.date === d.date);
      return h('div', { class: 'plan-item' }, h('b', { style: 'min-width:58px' }, d.date.slice(5)),
        it ? editor(it, p => patchPreview(it.id, p)) : h('span', { class: 'mut' }, d.kept ? 'Your saved item stays.' : 'No room today.'),
        h('span', { class: 'mut' }, `free ${(d.freeMin / 60).toFixed(1)} h · CPALE ${(d.used / 60).toFixed(1)} h · room ${(d.room / 60).toFixed(1)} h`),
        it ? h('button', { 'aria-label': 'Drop this day from the plan', onclick: () => { S.preview = { ...pv, items: pv.items.filter(x => x.id !== it.id) }; draw(); } }, '×') : null);
    };
    return h('section', { class: 'panel' },
      h('h2', {}, 'INTEG planner'),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'Classes come first. INTEG takes its daily budget, the CPALE floor stays free, and the rest goes to CPALE. One subject a day; each day lists the weakest open topics from your Tracker. Change any suggestion by hand.'),
      h('div', { class: 'tool' }, h('button', { class: S.horizon === 7 ? 'on' : '', onclick: () => { S.horizon = 7; draw(); } }, '7 days'),
        h('button', { class: S.horizon === 14 ? 'on' : '', onclick: () => { S.horizon = 14; draw(); } }, '2 weeks'),
        h('span', { style: 'flex:1' }),
        h('button', { class: ip.mode === 'order' ? 'on' : '', onclick: () => saveIp({ mode: 'order' }) }, 'My order'),
        h('button', { class: ip.mode === 'weakest' ? 'on' : '', onclick: () => saveIp({ mode: 'weakest' }) }, 'Weakest first')),
      ip.mode === 'weakest'
        ? h('div', { class: 'tool' }, h('span', { class: 'mut' }, 'Ranked by lowest tracker mastery (or logged result if a subject has no topics): '), ...ranked.map((id, i) => h('span', { class: 'chip2' }, `${i + 1}. ${id}${scores[id] == null ? '' : ' · ' + fmt(scores[id]) + '%'}`)))
        : h('div', { class: 'order-list' }, ...order.map((id, i) => h('div', { class: 'order-item' }, h('b', {}, id), h('span', { class: 'mut' }, scores[id] == null ? 'no data' : fmt(scores[id]) + '%'),
          h('button', { onclick: () => move(i, -1), disabled: i === 0, title: 'Move up' }, '↑'), h('button', { onclick: () => move(i, 1), disabled: i === order.length - 1, title: 'Move down' }, '↓')))),
      h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: gen }, pv ? 'Suggest again' : `Suggest a plan for the next ${horizon} days`)),
      pv ? h('div', { class: 'panel', style: 'margin-top:8px' }, h('h3', {}, 'Suggested INTEG plan (not saved yet)'),
        ...pv.days.map(pvRow),
        h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: accept }, 'Accept and save this plan'), h('button', { onclick: () => { S.preview = null; draw(); } }, 'Discard'))) : null,
      h('h3', { style: 'margin-top:14px' }, 'Saved INTEG plan'),
      saved.length ? saved.map(itemRow) : h('p', { class: 'mut' }, 'No saved INTEG plan yet. Suggest one, then accept it.'));
  };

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
