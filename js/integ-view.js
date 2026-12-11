import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, localISO, overall, kidsOf, filesUnder, markRemoved, nodeTrack } from './model.js';
import { getSubj, setSubj } from './views.js';
import { DAY_NAMES, WEEK_ORDER, grade, whatIf, normCfg, validClass, overlap, hoursOf, weeklyHours, classesByDay } from './integ.js';
import { addDays, freeHours, classHoursOn } from './planner.js';
import { normTask, inTerm, classEntries } from './tasks.js';
import { trackOf, entriesForType, typeAverage } from './track.js';
import { buildIntegPlan, rankSubjects } from './integ-plan.js';
import { PHASES, summarize, stagesOf, scoreOf, isComplete, needsReview, withStage, parseTopicNames } from './integ-topics.js';

const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const fmt = n => (n == null || !Number.isFinite(n) ? '–' : (Math.round(n * 100) / 100).toFixed(2));
const hrs = n => (Math.round(n * 10) / 10) + ' h';

export async function integPage(root) {
  const S = { tab: (location.hash.match(/[?&]tab=(\w+)/) || [])[1] || 'grades', subj: getSubj(), calMonth: localISO().slice(0, 7), calDay: localISO(), calScope: 'integ', horizon: 7, preview: null };
  if (!['grades', 'tracker', 'results', 'classes'].includes(S.tab)) S.tab = 'grades';
  let progress = {}, classes = [], rows = [], term = { start: '', end: '' }, plan = null, tasks = [], assess = [], aRows = [], types = [], scoreMap = new Map(), exam = '', ip = { items: [], mode: 'order', order: [...SUBJECTS] }, cpaleItems = [], nodes = [];
  const load = async () => {
    [classes, rows, tasks, assess, aRows, types, nodes] = await Promise.all([db.all('classes'), db.all('integ'), db.all('tasks'), db.all('assessments'), db.all('assessmentRows'), db.assessTypes(), db.all('nodes')]);
    plan = await db.planCfg();
    cpaleItems = await db.all('plan');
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

  // ---- tracker: the INTEG syllabus, three phases, weighted mastery ----
  // The tree uses the same stores as the CPALE syllabus (nodes + progress), marked with track: 'integ'.
  // A subject root is created on the first chapter, so nothing is seeded and the user builds the list.
  const myNodes = () => nodes.filter(n => n.subject === S.subj && nodeTrack(n) === 'integ' && !n.removedAt);
  const rootNode = () => myNodes().find(n => n.kind === 'topic' && !n.parent) || null;
  const chapters = () => { const r = rootNode(); return r ? myNodes().filter(n => n.kind === 'group' && n.parent === r.id).sort((a, b) => a.order - b.order) : []; };
  const topicsIn = ch => myNodes().filter(n => n.kind === 'file' && n.parent === ch.id).sort((a, b) => a.order - b.order);
  const nowISO = () => new Date().toISOString();
  const ensureRoot = async () => {
    const r = rootNode();
    if (r) return r;
    const t = { id: `i:${S.subj}:sheet`, subject: S.subj, track: 'integ', kind: 'topic', parent: null, name: S.subj, order: 0, createdAt: nowISO(), updatedAt: nowISO(), removedAt: null };
    await db.put('nodes', t); return t;
  };
  const addChapter = name => run(async () => {
    const r = await ensureRoot();
    const order = myNodes().filter(n => n.kind === 'group' && n.parent === r.id).length;
    await db.put('nodes', { id: 'i:' + S.subj + ':' + uid(), subject: S.subj, track: 'integ', kind: 'group', parent: r.id, name: name.trim(), order, createdAt: nowISO(), updatedAt: nowISO(), removedAt: null });
  }, 'add INTEG chapter');
  const addTopic = (ch, name) => run(async () => {
    const order = myNodes().filter(n => n.kind === 'file' && n.parent === ch.id).length;
    await db.put('nodes', { id: 'i:' + S.subj + ':' + uid(), subject: S.subj, track: 'integ', kind: 'file', parent: ch.id, name: name.trim(), order, createdAt: nowISO(), updatedAt: nowISO(), removedAt: null });
  }, 'add INTEG topic');
  const renameNode = (n, name) => { const v = name.trim(); if (!v || v === n.name) return; run(() => db.put('nodes', { ...n, name: v, updatedAt: nowISO() }), 'rename INTEG topic'); };
  const removeNode = n => {
    const items = filesUnder(n.id, kidsOf(nodes));
    const label = n.kind === 'file' ? n.name : `${n.name} with ${items.length} topic(s)`;
    if (!confirm(`Remove "${label}"? You can restore it in Settings > Recently removed.`)) return;
    run(() => db.putMany('nodes', markRemoved(nodes, n.id, nowISO())), 'remove INTEG topic');
  };
  const patchProgress = (n, patch) => run(() => db.put('progress', { ...(progress[n.id] || { id: n.id }), ...patch, updatedAt: nowISO() }), 'INTEG topic');
  const setStage = (n, key, on) => run(() => db.put('progress', withStage(progress[n.id] || { id: n.id }, key, on)), 'INTEG phase');

  const trackerPanel = () => {
    const today = localISO(), chs = chapters(), ids = chs.flatMap(ch => topicsIn(ch).map(t => t.id));
    const sum = summarize(ids, progress, today);
    const flagged = new Set(ids.filter(id => needsReview(progress[id], today)));
    const topicRow = t => {
      const rec = progress[t.id] || {}, stages = stagesOf(rec);
      const phases = PHASES.map(([key, label]) => {
        const inp = h('input', { type: 'checkbox', checked: stages[key], 'aria-label': label + ' done: ' + t.name, title: label });
        inp.addEventListener('change', () => setStage(t, key, inp.checked));
        return h('label', { class: 'trk-stage', title: label }, inp, h('span', {}, label.slice(0, 1)));
      });
      const talked = h('input', { type: 'checkbox', checked: !!rec.discussedOn, 'aria-label': 'Discussed: ' + t.name });
      talked.addEventListener('change', () => patchProgress(t, { discussedOn: talked.checked ? (rec.discussedOn || today) : '' }));
      const date = h('input', { type: 'date', value: rec.discussedOn || '', 'aria-label': 'Date discussed: ' + t.name, disabled: !rec.discussedOn });
      date.addEventListener('change', () => patchProgress(t, { discussedOn: date.value }));
      const conf = h('select', { class: 'self', 'aria-label': 'Confidence: ' + t.name },
        [['', 'Rate 1–10'], ...[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => [String(n), `${n} ${n >= 8 ? 'High' : n >= 5 ? 'Medium' : 'Low'}`])]
          .map(([v, l]) => h('option', { value: v, selected: String(rec.self == null ? '' : rec.self) === v }, l)));
      conf.addEventListener('change', () => patchProgress(t, { self: conf.value === '' ? null : Number(conf.value) }));
      return h('div', { class: 'trk-topic' },
        h('div', { class: 'trk-top' }, h('input', { class: 'trk-name', value: t.name, 'aria-label': 'Topic name', onchange: e => renameNode(t, e.target.value) }),
          h('span', { class: 'trk-score' + (scoreOf(rec) >= 100 ? ' ok' : '') }, scoreOf(rec) + '%'),
          h('button', { class: 'trk-x', 'aria-label': 'Remove ' + t.name, onclick: () => removeNode(t) }, '×')),
        h('div', { class: 'trk-controls' }, phases, h('span', { class: 'trk-sep' }), h('label', { class: 'trk-disc' }, talked, 'Discussed'), date, conf,
          flagged.has(t.id) ? h('span', { class: 'trk-flag', title: `Low confidence, or not touched for ${14} days` }, 'review') : null));
    };
    const chapterBlock = ch => {
      const list = topicsIn(ch), doneN = list.filter(t => isComplete(progress[t.id])).length;
      const name = h('input', { class: 'trk-ch-name', value: ch.name, 'aria-label': 'Chapter name', onchange: e => renameNode(ch, e.target.value) });
      const add = h('input', { type: 'text', placeholder: 'New topic', 'aria-label': 'New topic in ' + ch.name });
      const btn = h('button', { onclick: () => { const v = add.value.trim(); if (!v) { toast('Type a topic name.', 'err'); return; } addTopic(ch, v); } }, '+ Add');
      add.addEventListener('keydown', e => { if (e.key === 'Enter') btn.click(); });
      return h('section', { class: 'trk-chapter' },
        h('div', { class: 'trk-ch-head' }, name, h('span', { class: 'mut' }, `${doneN}/${list.length}`), h('button', { 'aria-label': 'Remove chapter ' + ch.name, onclick: () => removeNode(ch) }, '×')),
        list.length ? list.map(topicRow) : h('p', { class: 'mut', style: 'margin:4px 0' }, 'No topics yet.'),
        h('div', { class: 'trk-add' }, add, btn));
    };
    const newCh = h('input', { type: 'text', placeholder: 'Chapter name (for example 1 · Partnership)', 'aria-label': 'New chapter name' });
    const addCh = h('button', { onclick: () => { const v = newCh.value.trim(); if (!v) { toast('Type a chapter name.', 'err'); return; } addChapter(v); } }, '+ Add chapter');
    newCh.addEventListener('keydown', e => { if (e.key === 'Enter') addCh.click(); });
    const pasteCh = h('input', { type: 'text', placeholder: 'Chapter name', 'aria-label': 'Paste chapter name' });
    const pasteTa = h('textarea', { rows: 4, placeholder: 'One topic per line', 'aria-label': 'Topics, one per line' });
    const doPaste = () => {
      const name = pasteCh.value.trim(), list = parseTopicNames(pasteTa.value);
      if (!name) { toast('Type a chapter name first.', 'err'); return; }
      if (!list.length) { toast('Paste at least one topic.', 'err'); return; }
      run(async () => {
        const r = await ensureRoot();
        const order = myNodes().filter(n => n.kind === 'group' && n.parent === r.id).length, ch = { id: 'i:' + S.subj + ':' + uid(), subject: S.subj, track: 'integ', kind: 'group', parent: r.id, name, order, createdAt: nowISO(), updatedAt: nowISO(), removedAt: null };
        await db.put('nodes', ch);
        for (let i = 0; i < list.length; i++) await db.put('nodes', { id: 'i:' + S.subj + ':' + uid(), subject: S.subj, track: 'integ', kind: 'file', parent: ch.id, name: list[i], order: i, createdAt: nowISO(), updatedAt: nowISO(), removedAt: null });
      }, 'paste INTEG topics');
    };
    const bar = (label, p) => h('div', { class: 'trk-phasebar' }, h('span', {}, `${label} ${Math.round(p.pct)}%`), h('div', { class: 'bar' }, h('i', { style: `width:${p.pct}%` })));
    return h('section', { class: 'panel' },
      h('div', { class: 'hrow1', style: 'margin:0 0 2px' }, h('h2', { style: 'margin:0' }, 'INTEG tracker · ' + S.subj), h('span', { class: 'mut', style: 'font-size:12px' }, `${sum.total} topic(s)`)),
      h('p', { class: 'mut', style: 'margin:0;font-size:12.5px' }, 'Notes 20%, Theory 30%, Drills 50%. A topic is done when all three are ticked. Coverage needs no quiz score.'),
      h('div', { class: 'integ-cards' },
        card('Weighted mastery', Math.round(sum.mastery) + '%', sum.total ? `${sum.covered} of ${sum.total} topics done` : 'Add a topic to start'),
        card('Notes', Math.round(sum.phases.notes.pct) + '%', `${sum.phases.notes.done} of ${sum.total}`),
        card('Theory', Math.round(sum.phases.theory.pct) + '%', `${sum.phases.theory.done} of ${sum.total}`),
        card('Drills', Math.round(sum.phases.drills.pct) + '%', `${sum.phases.drills.done} of ${sum.total}`)),
      h('div', { class: 'trk-bars' }, bar('Notes', sum.phases.notes), bar('Theory', sum.phases.theory), bar('Drills', sum.phases.drills)),
      h('div', { class: 'trk-strip' }, sum.review ? h('span', { class: 'trk-flag' }, `${sum.review} to review`) : h('span', { class: 'mut' }, 'No topic needs review.'),
        h('span', { class: 'mut' }, `Low confidence or not touched for 14 days.`)),
      chs.length ? chs.map(chapterBlock) : h('div', { class: 'trk-empty' }, h('b', {}, 'No topics yet.'), h('div', { class: 'mut' }, 'INTEG starts empty. Add your first chapter below, then add topics as the class moves.')),
      h('div', { class: 'trk-add' }, newCh, addCh),
      h('details', { class: 'more', style: 'margin-top:8px' }, h('summary', {}, 'Paste many topics at once'),
        h('div', { class: 'trk-paste' }, pasteCh, pasteTa, h('button', { onclick: doPaste }, 'Add chapter with these topics'))));
  };

  // ---- results: the Integ side of Assessment History ----
  const resultsPanel = () => {
    const list = integList();
    const all = typeAverage(list.map(a => a.score));
    const newLink = `#/assessments?new=1&subj=${encodeURIComponent(S.subj)}&track=integ`;
    const perType = types.map(t => ({ t, ...typeAverage(list.filter(a => a.typeId === t.id).map(a => a.score)) })).filter(x => x.n);
    const tbl = h('table', { class: 'integ-table' },
      h('tr', {}, ['Date', 'Name', 'Type', 'Attempt', 'Score'].map(x => h('th', {}, x))),
      ...list.map(a => h('tr', {}, h('td', {}, a.date), h('td', {}, a.name), h('td', {}, typeName(a.typeId)),
        h('td', {}, a.attemptKind === 'repeat' ? `Repeat #${a.attemptNo}` : 'First'),
        h('td', {}, a.score == null ? (a.scheduled ? 'Scheduled' : '–') : fmt(a.score) + '%'))));
    return h('section', { class: 'panel' },
      h('h2', {}, 'INTEG results · ' + S.subj),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'Only results you logged with the INTEG track are here. They are also stored once, so the same row shows in Assessment History and feeds the grade calculator.'),
      h('div', { class: 'tool' }, h('a', { class: 'btnlink', href: newLink }, '+ Log an INTEG result'), h('a', { class: 'btnlink', href: '#/assessments' }, 'Assessment History'), h('span', { class: 'mut' }, `${list.length} result(s)`)),
      list.length ? h('div', { class: 'table-scroll' }, tbl) : h('p', { class: 'mut' }, 'No INTEG results yet. Log one to start the average for each component.'),
      perType.length ? h('div', { class: 'integ-cards' }, ...perType.map(x => card(x.t.name, fmt(x.avg) + '%', `${x.n} result(s) · average`))) : null,
      all.n ? h('p', { class: 'mut' }, `All ${S.subj} INTEG results: average ${fmt(all.avg)}%. This is evidence, not a grade: the grade uses the weights above.`) : null);
  };

  // ---- class schedule ----
  const classPanel = () => {
    const form = { subject: S.subj, day: 1, start: '08:00', end: '10:00', room: '' };
    const termStart = h('input', { type: 'date', value: term.start, 'aria-label': 'Term start' });
    const termEnd = h('input', { type: 'date', value: term.end, 'aria-label': 'Term end' });
    termStart.addEventListener('change', () => run(() => db.put('settings', { key: 'integTerm', start: termStart.value, end: termEnd.value }), 'term start'));
    termEnd.addEventListener('change', () => run(() => db.put('settings', { key: 'integTerm', start: termStart.value, end: termEnd.value }), 'term end'));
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

  // ---- planner: INTEG hours first, CPALE floor kept ----
  const subjectAvg = id => typeAverage(assess.filter(a => !a.removedAt && trackOf(a) === 'integ' && a.subject === id).map(a => scoreMap.get(a.id))).avg;
  const saveIp = patch => { S.preview = null; run(async () => { await db.put('settings', { key: 'integPlan', ...ip, ...patch }); }, 'integ plan'); };
  const plannerPanel = () => {
    const today = localISO(), horizon = S.horizon;
    const scores = Object.fromEntries(SUBJECTS.map(id => [id, subjectAvg(id)]));
    const ranked = rankSubjects({ subjects: SUBJECTS, scores, mode: ip.mode, order: ip.order });
    const order = [...ip.order.filter(id => SUBJECTS.includes(id)), ...SUBJECTS.filter(id => !ip.order.includes(id))];
    const gen = () => { S.preview = buildIntegPlan({ start: today, horizon, cfg: plan, classes, term, subjects: SUBJECTS, scores, order, mode: ip.mode, cpalePlan: cpaleItems, now: new Date().toISOString() }); draw(); };
    const accept = () => run(async () => { await db.put('settings', { key: 'integPlan', ...ip, items: S.preview.items }); S.preview = null; toast('INTEG plan saved'); }, 'save integ plan');
    const move = (i, delta) => { const a = [...order]; const j = i + delta; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; saveIp({ order: a }); };
    const saved = ip.items.filter(i => i.date >= today && i.date <= addDays(today, horizon - 1)).sort((a, b) => a.date.localeCompare(b.date) || a.subject.localeCompare(b.subject));
    const itemRow = i => {
      const box = h('input', { type: 'checkbox', checked: !!i.done, 'aria-label': 'Done: ' + i.subject });
      box.addEventListener('change', () => run(async () => { await db.put('settings', { key: 'integPlan', ...ip, items: ip.items.map(x => x.id === i.id ? { ...x, done: box.checked } : x) }); }, 'integ plan item'));
      return h('div', { class: 'plan-item' }, box, h('b', {}, i.subject), h('span', {}, i.date.slice(5)), h('span', { class: 'mut' }, `${i.minutes} min`),
        h('a', { class: 'btnlink', href: `#/study?track=integ&subj=${encodeURIComponent(i.subject)}&note=${encodeURIComponent(i.subject + ' INTEG study')}` }, 'Start'),
        h('button', { onclick: () => run(async () => { await db.put('settings', { key: 'integPlan', ...ip, items: ip.items.filter(x => x.id !== i.id) }); }, 'remove integ plan item') }, '×'));
    };
    const pv = S.preview;
    return h('section', { class: 'panel' },
      h('h2', {}, 'INTEG planner'),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'Classes come first. INTEG takes its daily budget, the CPALE floor stays free, and the rest goes to CPALE. One subject a day keeps the focus.'),
      h('div', { class: 'tool' }, h('button', { class: S.horizon === 7 ? 'on' : '', onclick: () => { S.horizon = 7; draw(); } }, '7 days'),
        h('button', { class: S.horizon === 14 ? 'on' : '', onclick: () => { S.horizon = 14; draw(); } }, '2 weeks'),
        h('span', { style: 'flex:1' }),
        h('button', { class: ip.mode === 'order' ? 'on' : '', onclick: () => saveIp({ mode: 'order' }) }, 'My order'),
        h('button', { class: ip.mode === 'weakest' ? 'on' : '', onclick: () => saveIp({ mode: 'weakest' }) }, 'Weakest first')),
      ip.mode === 'weakest'
        ? h('div', { class: 'tool' }, h('span', { class: 'mut' }, 'Ranked by lowest INTEG result: '), ...ranked.map((id, i) => h('span', { class: 'chip2' }, `${i + 1}. ${id}${scores[id] == null ? '' : ' · ' + fmt(scores[id]) + '%'}`)))
        : h('div', { class: 'order-list' }, ...order.map((id, i) => h('div', { class: 'order-item' }, h('b', {}, id), h('span', { class: 'mut' }, scores[id] == null ? 'no result' : fmt(scores[id]) + '%'),
          h('button', { onclick: () => move(i, -1), disabled: i === 0, title: 'Move up' }, '↑'), h('button', { onclick: () => move(i, 1), disabled: i === order.length - 1, title: 'Move down' }, '↓')))),
      h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: gen }, pv ? 'Suggest again' : `Suggest a plan for the next ${horizon} days`)),
      pv ? h('div', { class: 'panel', style: 'margin-top:8px' }, h('h3', {}, 'Suggested INTEG plan (not saved yet)'),
        ...pv.days.map(d => h('div', { class: 'plan-day' }, h('b', {}, `${d.date.slice(5)} · ${d.subject || '—'}`), h('span', {}, `${d.minutes} min`),
          h('span', { class: 'mut' }, `free ${(d.freeMin / 60).toFixed(1)} h · CPALE ${(d.used / 60).toFixed(1)} h · room ${(d.room / 60).toFixed(1)} h`),
          d.room < d.budget ? h('span', { class: 'mut' }, ` · budget ${(d.budget / 60).toFixed(1)} h`) : null)),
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
      h('div', { class: 'tabs' }, [['grades', 'Grade calculator'], ['tracker', 'Tracker'], ['results', 'Results'], ['classes', 'Class schedule']].map(([k, l]) => h('button', { class: S.tab === k ? 'on' : '', onclick: () => { S.tab = k; draw(); } }, l))),
      ['grades', 'tracker', 'results'].includes(S.tab) ? h('div', { class: 'tabs' }, SUBJECTS.map(id => h('button', { class: id === S.subj ? 'on' : '', onclick: () => { S.subj = id; setSubj(id); draw(); } }, id))) : null,
      S.tab === 'grades' ? gradePanel() : S.tab === 'tracker' ? trackerPanel() : S.tab === 'results' ? resultsPanel() : classPanel()
    ].filter(Boolean));
  };
  try { await load(); draw(); } catch (e) { report(e, 'integ'); }
}
