// One planner for both tracks, drawn as a week of clock times. 0.46.0
// You say when you study (a window for each day). Classes, lunch and the time after your last class are
// taken out, and the plan fills what is left: due reviews first, then study blocks by subject, plus the CPALE
// slice. Blocks can be dragged to another time or day, stretched, locked or deleted. INTEG has the first
// claim until its end date; after that CPALE takes everything. Saved blocks live in the same two stores as
// before (INTEG in settings, CPALE in plan), so the Calendar and the Tracker keep working.
import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, screenGroups, localISO } from './model.js';
import { buildEvidence, analyze } from './analytics.js';
import { recommend } from './reco.js';
import { generatePlan, missedItems, addDays, mondayOf, weekdayOf, resolveIntegEnd, planTick, planUntick, toMin, toHHMM, normWindows } from './planner.js';
import { planWeek, blocksToItems, gridEntries, moveEntry, isTimed, dayCapacity } from './week-engine.js';
import { weekGrid, clock12, DOW as GRID_DOW } from './week-view.js';
import { trackOf } from './track.js';
import { activeBlock } from './sprint2.js';
import { pullDueBeforeAssessment, dueStatus, dueByTopic, reviewPriority, reviewForecast, retentionStats, tuneFactor, normRecallCfg, placeDue, addCalendarDays } from './recall.js';
import { integTopics, subjectMastery, phasesFor, pickTopics } from './integ-topics.js';
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], hrs = m => (m / 60).toFixed(1) + ' h';
const STAT = { done: 'done', today: 'today', missed: 'missed', upcoming: '', unplanned: 'unplanned', none: '' };
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
// The Dashboard still reads hours per day. Keep them in step with the study windows (window length minus lunch).
const hoursFrom = (windows, lunchMin) => windows.map(w => (w.on ? Math.max(0, Math.round((toMin(w.end) - toMin(w.start) - lunchMin) / 30) / 2) : 0));
const dayLabel = date => `${DOW[new Date(date + 'T00:00:00Z').getUTCDay()]} ${date.slice(5)}`;

export async function plannerPage(root) {
  const S = { week: mondayOf(localISO()), sel: '', undo: [], notes: [], adding: false };
  let d;
  const today = () => localISO();
  const load = async () => {
    d = { nodes: await db.all('nodes'), rounds: await db.all('rounds'), screenings: await db.all('screenings'), assessments: await db.all('assessments'), rows: await db.all('assessmentRows'), prog: await db.all('progress'),
      types: await db.assessTypes(), cS: await db.screenCfg(), cA: await db.analyticsCfg(), cfg: await db.planCfg(), sessions: await db.all('sessions'), plan: await db.all('plan'),
      classes: await db.all('classes'), recalls: await db.all('recalls'), term: (await db.get('settings', 'integTerm')) || { start: '', end: '' }, blocks: await db.blocksCfg(), phCfg: (await db.get('settings', 'integPhases')) || {} };
    const savedIp = (await db.get('settings', 'integPlan')) || {};
    d.ip = { items: Array.isArray(savedIp.items) ? savedIp.items : [] };
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const P = (title, ...k) => h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, title), ...k);
  const integAssessments = () => d.assessments.filter(a => !a.removedAt && trackOf(a) === 'integ' && a.date);
  // INTEG ends at the date you type, else the later of the term end and the last INTEG assessment.
  const effCfg = () => ({ ...d.cfg, integEnd: resolveIntegEnd({ cfg: d.cfg, term: d.term, assessments: integAssessments() }) });

  const subjectData = () => {
    const skip = new Set(d.types.filter(t => !t.countsTowardMastery).map(t => t.id)), ev = buildEvidence({ ...d, skipTypes: skip }), now = new Date(), isDone = id => d.prog.some(p => p.id === id && p.done);
    const subjects = [], due = [];
    for (const s of SUBJECTS) {
      const groups = screenGroups(d.nodes, s); if (!groups.length) continue;
      const res = analyze({ groups, items: ev.items, excluded: ev.excluded, cA: d.cA, cS: d.cS, now });
      subjects.push({ id: s, topics: res.per.map(p => ({ gid: p.g.group.id, name: `${p.g.group.catalogId ? p.g.group.catalogId + ' · ' : ''}${p.g.group.name}`, size: p.g.size, ticked: p.g.files.filter(f => isDone(f.id)).length, S: p.S, tos: p.g.group.tos })) });
      const hasScr = res.selfRated > 0;
      for (const r of recommend({ per: res.per, cS: d.cS, cA: d.cA, now, hasScreening: hasScr, subject: s }).items.filter(r => r.kind === 'retest')) due.push({ id: r.id, subject: s, name: r.title, priority: r.priority });
    }
    return { subjects, due: due.sort((a, b) => b.priority - a.priority) };
  };

  // Everything the INTEG day rule needs: tracker topics, mastery, due recalls and the last planned date.
  const integInputs = (horizonEnd = addDays(today(), 21)) => {
    const t = today(), progById = Object.fromEntries(d.prog.map(x => [x.id, x]));
    const topicsBySubject = {}, mastery = {};
    for (const id of SUBJECTS) { const list = integTopics(d.nodes, progById, id, phasesFor(d.phCfg, id), t); topicsBySubject[id] = list; mastery[id] = subjectMastery(list); }
    // One due date per topic: the latest review's next date, or the first review a plan tick scheduled.
    const recalls = [...dueByTopic(d.recalls, progById).values()].map(x => {
      const topic = d.nodes.find(n => n.id === x.topicId && n.kind === 'file' && !n.removedAt && n.track === 'integ');
      if (!topic) return null;
      const events = integAssessments().filter(a => a.subject === topic.subject && d.rows.some(r => r.assessmentId === a.id && r.groupId === topic.id)).map(a => ({ topicId: topic.id, date: a.date }));
      const due = pullDueBeforeAssessment(x.due, events, topic.id, t, x.completedAt || t);
      const sc = x.sched || {};
      return { topicId: topic.id, name: `${topic.subject} · ${topic.name}`, subject: topic.subject, due, status: dueStatus(due, t), first: x.first,
        priority: reviewPriority({ due, today: t, interval: sc.interval || 7, lapses: sc.lapses || 0, band: x.band }) };
    }).filter(x => x && x.due <= horizonEnd);
    const lastStudied = {};
    for (const it of d.ip.items) if (it.done && it.date && it.subject && it.block !== 'review') lastStudied[it.subject] = !lastStudied[it.subject] || it.date > lastStudied[it.subject] ? it.date : lastStudied[it.subject];
    return { topicsBySubject, mastery, recalls, lastStudied };
  };

  const numField = (val, min, max, stepValue, onChange, label, unit = '') => {
    const i = h('input', { type: 'number', min, max, step: stepValue, value: val, class: 'num', 'aria-label': label });
    i.addEventListener('change', () => {
      const v = Number(i.value);
      if (i.value.trim() === '' || !Number.isFinite(v) || v < min || v > max) { toast(`${label}: enter a number from ${min} to ${max}.`, 'err'); draw(); return; }
      onChange(v);
    });
    return h('span', { class: 'numwrap' }, i, unit ? h('span', { class: 'unit' }, unit) : null);
  };

  // ---- one settings area at the top ----
  const settingsPanel = () => {
    const { cfg } = d, save = patch => run(() => db.put('settings', { key: 'plan', ...cfg, ...patch }), 'plan settings');
    const end = h('input', { type: 'date', value: cfg.integEnd || '', 'aria-label': 'INTEG ends on' });
    end.addEventListener('change', () => {
      const v = end.value.trim();
      if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('Enter a valid date, or leave it empty.', 'err'); draw(); return; }
      save({ integEnd: v });
    });
    const autoEnd = resolveIntegEnd({ cfg, term: d.term, assessments: integAssessments() });
    const noAfter = h('input', { type: 'checkbox', checked: cfg.noStudyAfterClass !== false, 'aria-label': 'No studying after my last class' });
    noAfter.addEventListener('change', () => save({ noStudyAfterClass: noAfter.checked }));
    const tune = h('input', { type: 'checkbox', checked: cfg.recallTune !== false, 'aria-label': 'Adjust review gaps from my results' });
    tune.addEventListener('change', () => save({ recallTune: tune.checked }));
    return P('Plan settings',
      h('div', { class: 'field', style: 'margin-bottom:6px' }, h('span', {}, 'When you study each day')),
      h('table', { class: 'daygrid' },
        h('tr', {}, h('th', {}, ''), h('th', {}, 'Study'), h('th', {}, 'From'), h('th', {}, 'Until')),
        ...DAY_ORDER.map(g => {
          const w = cfg.windows[g];
          const on = h('input', { type: 'checkbox', checked: w.on, 'aria-label': DOW[g] + ' study day' });
          const from = h('input', { type: 'time', step: 900, value: w.start, 'aria-label': DOW[g] + ' study from', disabled: !w.on });
          const until = h('input', { type: 'time', step: 900, value: w.end, 'aria-label': DOW[g] + ' study until', disabled: !w.on });
          const saveWin = () => {
            if (!(toMin(until.value) - toMin(from.value) >= 60)) { toast(`${DOW[g]}: study must run at least an hour (from before until).`, 'err'); draw(); return; }
            const windows = cfg.windows.map((x, i) => (i === g ? { on: on.checked, start: from.value, end: until.value } : x));
            save({ windows, hours: hoursFrom(windows, cfg.lunchMin), sundaysOff: !windows[0].on });
          };
          on.addEventListener('change', saveWin); from.addEventListener('change', saveWin); until.addEventListener('change', saveWin);
          return h('tr', {}, h('td', {}, DOW[g]), h('td', {}, on), h('td', {}, from), h('td', {}, until));
        })),
      h('div', { class: 'fieldgrid', style: 'margin-top:12px' },
        h('label', { class: 'field' }, h('span', {}, 'Lunch from'), (() => { const i = h('input', { type: 'time', step: 900, value: cfg.lunchStart, 'aria-label': 'Lunch from' }); i.addEventListener('change', () => save({ lunchStart: i.value })); return i; })()),
        h('label', { class: 'field' }, h('span', {}, 'Lunch length (min)'), numField(cfg.lunchMin, 0, 180, 15, v => save({ lunchMin: Math.round(v), hours: hoursFrom(cfg.windows, Math.round(v)) }), 'Lunch length', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Break between blocks (min)'), numField(cfg.breakMin, 0, 60, 15, v => save({ breakMin: Math.round(v) }), 'Break length', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Stop before a class (min)'), numField(cfg.bufferMin, 0, 120, 15, v => save({ bufferMin: Math.round(v) }), 'Time before a class', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Rest after a class (min)'), numField(cfg.afterClassMin, 0, 60, 15, v => save({ afterClassMin: Math.round(v) }), 'Time after a class', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Shortest study block (min)'), numField(cfg.minStudyMin, 15, 120, 15, v => save({ minStudyMin: Math.round(v) }), 'Shortest study block', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Longest block (min)'), numField(cfg.maxBlockMin, 60, 240, 15, v => save({ maxBlockMin: Math.round(v) }), 'Longest block', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Touch every subject within (days)'), numField(cfg.coverageDays, 2, 14, 1, v => save({ coverageDays: Math.round(v) }), 'Coverage days', 'd'))),
      h('label', { class: 'field', style: 'margin-top:10px' }, noAfter, h('span', { style: 'margin-left:8px' }, 'No studying after my last class of the day')),
      h('div', { class: 'fieldgrid', style: 'margin-top:14px' },
        h('label', { class: 'field' }, h('span', {}, 'INTEG ends on'), end,
          h('div', { class: 'mut' }, autoEnd ? `Empty = ${autoEnd} (term end or last INTEG assessment).` : 'Empty = INTEG never ends.')),
        h('label', { class: 'field' }, h('span', {}, 'CPALE each day (h)'), numField(cfg.cpaleFloor, 0, 8, 0.5, v => save({ cpaleFloor: v }), 'CPALE each day', 'h')),
        h('label', { class: 'field' }, h('span', {}, 'Topic length (min)'), numField(cfg.topicMinutes, 10, 120, 5, v => save({ topicMinutes: Math.round(v) }), 'Topic length', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Review length (min)'), numField(cfg.reviewMinutes, 0, 120, 5, v => save({ reviewMinutes: Math.round(v), reviewMinutesSet: true }), 'Review length', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Got-it line (%)'), numField(cfg.gotIt, 50, 100, 1, v => save({ gotIt: Math.round(v) }), 'Got-it line', '%')),
        h('label', { class: 'field' }, h('span', {}, 'Re-study line (%)'), numField(cfg.closeLine, 30, 99, 1, v => save({ closeLine: Math.round(v) }), 'Re-study line', '%')),
        h('label', { class: 'field' }, h('span', {}, 'Questions to count'), numField(cfg.recallMinQ, 5, 100, 1, v => save({ recallMinQ: Math.round(v) }), 'Questions to count', 'q'))),
      h('label', { class: 'field', style: 'margin-top:10px' }, tune, h('span', { style: 'margin-left:8px' }, 'Adjust review gaps from my results (shorter if I miss, longer if I never do)')),
      h('div', { class: 'mut', style: 'margin-top:10px' }, 'Classes from the INTEG class schedule are taken out of these times, with the stop and rest times above. INTEG has the first claim until its end date. After that date CPALE takes every free hour. The CPALE weekly minimum is only a warning; it never cuts INTEG time.'));
  };

  // ---- reviews: what is already scheduled, how you are retaining, and topics that need re-reading ----
  const reviewsPanel = () => {
    const t = today(), cfg = d.cfg, rc = normRecallCfg(cfg), progById = Object.fromEntries(d.prog.map(x => [x.id, x]));
    const live = new Map(d.nodes.filter(n => n.kind === 'file' && !n.removedAt && n.track === 'integ').map(n => [n.id, n]));
    const dues = [...dueByTopic(d.recalls, progById).values()].filter(x => live.has(x.topicId));
    const fc = reviewForecast({ dues: dues.map(x => x.due), perMin: cfg.reviewMinutes, start: t, weeks: 8 });
    const st = retentionStats(d.recalls, rc), tf = tuneFactor(d.recalls, rc);
    // Free study time in this week, from your windows and classes. Reviews above half of it are flagged.
    const weekMin = Array.from({ length: 7 }, (_, i) => dayCapacity({ date: addDays(mondayOf(t), i), cfg: effCfg(), classes: d.classes, term: d.term }).usableMin).reduce((a, v) => a + v, 0);
    const pct = v => Math.round(v * 100) + '%';
    const leeches = dues.filter(x => x.sched && x.sched.leech);
    const stat = st.n
      ? `Last ${st.n} review${st.n === 1 ? '' : 's'}: ${pct(st.retained)} at or above ${rc.close}%, ${pct(st.mastered)} at ${rc.gotIt}% or more. ` + (!rc.tune ? 'Gap adjustment is off.' : st.n < rc.tuneMin ? `Gaps start adjusting after ${rc.tuneMin} reviews.` : tf < 1 ? 'Too many misses, so new gaps are about 10% shorter.' : tf > 1 ? 'Almost no misses, so new gaps are about 10% longer.' : 'Gaps are on target.')
      : 'No reviews finished yet. Tick a plan item, or press Recall on a topic in the INTEG tracker.';
    return P('Reviews coming up',
      h('p', { class: 'mut', style: 'margin:0 0 8px' }, stat),
      dues.length ? h('table', { class: 'daygrid' },
        h('tr', {}, h('th', {}, 'Week'), h('th', {}, 'Reviews'), h('th', {}, 'Time')),
        ...fc.map((w, i) => h('tr', {}, h('td', {}, i === 0 ? `${dayLabel(w.from)} – ${dayLabel(w.to)} (incl. overdue)` : `${dayLabel(w.from)} – ${dayLabel(w.to)}`), h('td', {}, String(w.count)),
          h('td', { class: weekMin && w.minutes > weekMin * 0.5 ? 'recall-overdue' : '' }, w.count ? hrs(w.minutes) + (weekMin && w.minutes > weekMin * 0.5 ? ' · over half your week' : '') : '–')))) : null,
      h('div', { class: 'mut', style: 'margin-top:8px' }, `Only reviews that already have a date are counted. Each review you finish adds its next date, so later weeks fill in. Reviews are ${cfg.reviewMinutes} minutes each.`),
      leeches.length ? h('div', { style: 'margin-top:10px' }, h('b', {}, 'Re-read these, then review again: '),
        ...leeches.map((x, i) => h('span', {}, i ? ', ' : '', h('a', { href: '#/reader?topic=' + encodeURIComponent(x.topicId) }, (live.get(x.topicId) || {}).name || 'Topic')))) : null);
  };

  // ---- saving. Blocks are kept in the same two stores as before, now with start and end times ----
  const saveIp = items => db.put('settings', { key: 'integPlan', items });
  const snap = () => ({ ip: d.ip.items, plan: d.plan });
  const remember = () => { S.undo.push(snap()); if (S.undo.length > 10) S.undo.shift(); };
  const entriesNow = () => gridEntries(d.ip.items, d.plan);
  const findEntry = key => entriesNow().find(e => e.key === key) || null;
  const saveItems = async (store, items) => {
    if (store === 'ip') await saveIp(d.ip.items.map(x => items.find(i => i.id === x.id) || x));
    else await db.putMany('plan', items);
  };

  // An INTEG tick writes the work to each topic's Tracker record: the minutes and the plan date, and it
  // schedules the topic's first review for the next study day.
  const tickTopics = async (it, on) => {
    for (const t of it.topics || []) {
      const cur = await db.get('progress', t.id);
      const rec = cur || { id: t.id };
      const next = on ? { ...planTick(rec, it), updatedAt: new Date().toISOString() } : { ...planUntick(rec, it) };
      const reviewed = d.recalls.some(r => r.topicId === t.id && r.status === 'completed');
      if (on && !reviewed && !rec.firstRecallDue) { next.firstRecallDue = placeDue(today(), 1); next.firstRecallFrom = it.id; }
      if (!on && rec.firstRecallFrom === it.id) { delete next.firstRecallDue; delete next.firstRecallFrom; }
      await db.put('progress', next);
    }
  };
  const setDone = async (entry, on) => {
    S.undo = [];   // a tick also changes the Tracker, so earlier undo steps would no longer match
    const items = entry.items.map(x => ({ ...x, done: on }));
    await saveItems(entry.store, items);
    if (entry.store === 'ip' && entry.kind === 'study') for (const it of items) await tickTopics(it, on);
  };

  // ---- planning ----
  const nowMinutes = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  const generate = span => run(async () => {
    const t = today(), cfg = effCfg();
    const start = S.week > t ? S.week : t, end = addDays(S.week, span - 1);
    if (end < start) { toast('That week is in the past. Go to this week or a later one.', 'err'); return; }
    const dates = []; for (let x = start; x <= end; x = addDays(x, 1)) dates.push(x);
    const timedFixed = [...d.ip.items, ...d.plan].filter(it => dates.includes(it.date) && isTimed(it) && (it.done || it.locked || it.manual));
    const fixed = {};
    for (const it of timedFixed) (fixed[it.date] || (fixed[it.date] = [])).push({ start: toMin(it.start), end: toMin(it.end) });
    const inp = integInputs(addDays(end, 0));
    const usedTopics = new Set(timedFixed.flatMap(it => (it.topics || []).map(x => x.id)));
    for (const it of timedFixed) if (it.block === 'study' && it.subject && (!inp.lastStudied[it.subject] || it.date > inp.lastStudied[it.subject])) inp.lastStudied[it.subject] = it.date;
    const { subjects: cSubjects, due } = subjectData();
    const buildCpale = minutesByDate => generatePlan({ start: dates[0], horizon: dates.length, cfg, subjects: cSubjects, due, cS: d.cS, classes: d.classes, term: d.term, minutesByDate }).days;
    const res = planWeek({ dates, cfg, classes: d.classes, term: d.term, integ: { subjects: SUBJECTS, ...inp, pick: pickTopics, usedTopics }, buildCpale, fixed, today: t, nowMin: nowMinutes() });
    const made = blocksToItems(res.days, new Date().toISOString());
    const stale = it => dates.includes(it.date) && !it.done && !it.locked && !it.manual;
    remember();
    // A block you moved keeps its old id, so a new block must never reuse an id that is kept.
    const keptIp = d.ip.items.filter(it => !stale(it)), keptPlan = d.plan.filter(it => !stale(it));
    const unique = (list, kept) => { const taken = new Set(kept.map(x => x.id)); return list.map(it => { let id = it.id; while (taken.has(id)) id += '+'; taken.add(id); return { ...it, id }; }); };
    for (const p of d.plan.filter(stale)) await db.del('plan', p.id);
    await db.putMany('plan', unique(made.plan, keptPlan));
    await saveIp([...keptIp, ...unique(made.ip, keptIp)]);
    S.sel = '';
    S.notes = [...res.warnings, ...res.days.flatMap(day => day.notes.filter(n => !/^Sunday is off/.test(n)).map(n => `${GRID_DOW[weekdayOf(day.date)]} ${day.date.slice(5)}: ${n}`))];
    toast(`Planned ${made.ip.length + made.plan.length} blocks. Drag any block to change it.`);
  }, 'plan the week');

  const undo = () => run(async () => {
    const s0 = S.undo.pop(); if (!s0) return;
    const keep = new Set(s0.plan.map(p => p.id));
    for (const p of d.plan) if (!keep.has(p.id)) await db.del('plan', p.id);
    await db.putMany('plan', s0.plan); await saveIp(s0.ip);
    toast('Undone');
  }, 'undo');

  const commitMove = (entry, change) => run(async () => {
    if (!entry) return;                        // a drag that ended where it began
    remember();
    await saveItems(entry.store, moveEntry(entry, change));
  }, 'move block');
  const mutate = (entry, fn, undoable = true) => run(async () => { if (undoable) remember(); await saveItems(entry.store, entry.items.map(fn)); }, 'edit block');
  const removeEntry = entry => run(async () => {
    remember();
    if (entry.store === 'plan') for (const x of entry.items) await db.del('plan', x.id);
    else await saveIp(d.ip.items.filter(x => !entry.items.some(i => i.id === x.id)));
    S.sel = '';
  }, 'remove block');

  const addManual = form => run(async () => {
    const start = toMin(form.start.value), end = toMin(form.end.value), date = form.date.value, subject = form.subject.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(end - start >= 15)) { toast('Pick a date and a start before the end.', 'err'); return; }
    remember();
    const it = { id: 'ipm:' + Date.now().toString(36), date, subject, kind: 'integ-plan', block: 'study', done: false, manual: true, locked: false, start: toHHMM(start), end: toHHMM(end), minutes: end - start, topics: [], recalls: [], reason: 'added by you', note: form.note.value.trim(), createdAt: new Date().toISOString() };
    await saveIp([...d.ip.items, it]);
    S.sel = it.id; S.adding = false;
  }, 'add block');

  // ---- the grid, its toolbar and the block details ----
  const weekLabel = () => { const a = S.week, b = addDays(S.week, 6); const m = x => new Date(x + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); return `${m(a)} to ${m(b)}, ${b.slice(0, 4)}`; };
  const go = n => { S.week = n === 0 ? mondayOf(today()) : addDays(S.week, n * 7); S.sel = ''; draw(); };

  const timeInput = (value, label, onSet, disabled = false) => {
    const i = h('input', { type: 'time', step: 900, value: toHHMM(value), 'aria-label': label, disabled });
    i.addEventListener('change', () => { const m = toMin(i.value); if (!Number.isFinite(m)) { draw(); return; } onSet(m); });
    return i;
  };

  const detailPanel = entry => {
    const it = entry.items[0], names = { review: 'Reviews', cpale: 'CPALE', study: entry.subject };
    const done = h('input', { type: 'checkbox', checked: entry.done, 'aria-label': 'Done' });
    done.addEventListener('change', () => run(() => setDone(entry, done.checked), 'done'));
    const lock = h('input', { type: 'checkbox', checked: entry.locked, 'aria-label': 'Lock this block' });
    lock.addEventListener('change', () => mutate(entry, x => ({ ...x, locked: lock.checked }), false));
    const date = h('input', { type: 'date', value: entry.date, 'aria-label': 'Date' });
    date.addEventListener('change', () => { if (date.value) commitMove(entry, { date: date.value }); });
    const fixedLen = entry.store === 'plan' || entry.kind === 'review';
    const body = entry.kind === 'review'
      ? h('div', {}, ...(it.recalls || []).map(r => h('div', { class: 'frow' }, h('span', { style: 'flex:1' }, `${r.subject ? r.subject + ' · ' : ''}${String(r.name || '').replace(/^[A-Z]+ · /, '')}`),
        h('a', { class: 'btnlink', href: `#/integ?tab=tracker&subj=${encodeURIComponent(r.subject || '')}&recall=${encodeURIComponent(r.id)}` }, 'Start review'))),
      (it.recalls || []).length ? null : h('p', { class: 'mut' }, 'No reviews were due when this was planned.'))
      : entry.kind === 'cpale'
        ? h('div', {}, ...entry.items.map(x => h('div', { class: 'frow' }, h('span', { style: 'flex:1' }, `${x.subject} · ${x.name}${x.label ? ' · ' + x.label : ''} · ${x.minutes} min`),
          h('a', { class: 'btnlink', href: `#/study?subj=${encodeURIComponent(x.subject)}&gid=${encodeURIComponent(x.gid || '')}` }, 'Start'))))
        : h('div', {}, it.reason ? h('p', { class: 'mut', style: 'margin:0 0 6px' }, `Why this subject: ${it.reason}.`) : null,
          ...(it.topics || []).map(tp => h('div', { class: 'frow' }, h('span', { style: 'flex:1' }, `${tp.name}${tp.minutes ? ' · ' + tp.minutes + ' min' : ''}`),
            h('button', { 'aria-label': 'Remove ' + tp.name, onclick: () => mutate(entry, x => { const rest = (x.topics || []).filter(y => y.id !== tp.id); return { ...x, topics: rest }; }) }, '×'))),
          (it.topics || []).length ? null : h('p', { class: 'mut' }, it.note || 'No topics in this block.'),
          h('a', { class: 'btnlink', href: `#/study?track=integ&subj=${encodeURIComponent(entry.subject)}&note=${encodeURIComponent(entry.subject + ' INTEG study' + ((it.topics || []).length ? ': ' + it.topics.map(x => x.name).join(', ') : ''))}` }, 'Start'));
    return h('div', { class: 'panel wk-detail' },
      h('div', { class: 'tool', style: 'justify-content:space-between;margin:0 0 6px' }, h('h3', { style: 'margin:0' }, `${names[entry.kind]} · ${clock12(entry.start)} to ${clock12(entry.end)}`),
        h('button', { onclick: () => { S.sel = ''; draw(); } }, 'Close')),
      h('div', { class: 'tool' },
        h('label', { class: 'field' }, h('span', {}, 'Day'), date),
        h('label', { class: 'field' }, h('span', {}, 'From'), timeInput(entry.start, 'Start time', m => commitMove(entry, { start: m, end: entry.end - entry.start + m }))),
        h('label', { class: 'field' }, h('span', {}, 'Until'), timeInput(entry.end, 'End time', m => (m > entry.start ? commitMove(entry, { end: m }) : toast('The end must be after the start.', 'err')), fixedLen)),
        h('label', { class: 'field' }, done, h('span', { style: 'margin-left:6px' }, 'Done')),
        h('label', { class: 'field' }, lock, h('span', { style: 'margin-left:6px' }, 'Lock (replanning keeps it)'))),
      body,
      h('div', { class: 'tool' }, h('button', { class: 'danger', onclick: () => removeEntry(entry) }, 'Delete this block')));
  };

  const addForm = () => {
    const f = {
      subject: h('select', { 'aria-label': 'Subject' }, ...SUBJECTS.map(x => h('option', { value: x }, x))),
      date: h('input', { type: 'date', value: S.week > today() ? S.week : today(), 'aria-label': 'Date' }),
      start: h('input', { type: 'time', step: 900, value: '10:00', 'aria-label': 'Start' }), end: h('input', { type: 'time', step: 900, value: '11:30', 'aria-label': 'End' }),
      note: h('input', { type: 'text', placeholder: 'What to study (optional)', 'aria-label': 'Note', style: 'min-width:200px' })
    };
    return h('div', { class: 'panel wk-detail' }, h('h3', { style: 'margin:0 0 6px' }, 'Add your own study block'),
      h('div', { class: 'tool' }, f.subject, f.date, f.start, f.end, f.note,
        h('button', { class: 'btn-primary', onclick: () => addManual(f) }, 'Add'), h('button', { onclick: () => { S.adding = false; draw(); } }, 'Cancel')),
      h('div', { class: 'mut' }, 'Your own blocks are kept when you re-plan.'));
  };

  const itemRow = (track, it) => {
    const done = h('input', { type: 'checkbox', checked: !!it.done, 'aria-label': 'Done: ' + (it.subject || '') });
    const remove = track === 'cpale'
      ? () => run(() => db.del('plan', it.id), 'remove plan item')
      : () => run(async () => { await saveIp(d.ip.items.filter(x => x.id !== it.id)); }, 'remove integ item');
    done.addEventListener('change', track === 'cpale'
      ? () => run(() => db.put('plan', { ...it, done: done.checked }), 'plan item')
      : () => run(async () => { await saveIp(d.ip.items.map(x => (x.id === it.id ? { ...x, done: done.checked } : x))); if (it.block !== 'review') await tickTopics(it, done.checked); }, 'integ done'));
    const what = track === 'cpale' ? `${it.subject} · ${it.name}` : `${it.subject} · ${(it.topics || []).map(x => x.name).join(', ') || (it.block === 'review' ? 'reviews' : 'study')}`;
    const when = isTimed(it) ? `${clock12(toMin(it.start))}` : '';
    return h('div', { class: 'plan-item' }, done, h('b', { style: 'min-width:48px' }, it.date.slice(5)), h('span', { class: 'mut' }, when), h('span', { class: track === 'cpale' ? 'mut' : '' }, what),
      h('span', { class: 'mut' }, `${it.minutes || 0} min`), h('button', { 'aria-label': 'Remove plan item', onclick: remove }, '×'));
  };

  const weekPanel = () => {
    const t = today(), cfg = effCfg(), entries = entriesNow();
    const sel = S.sel ? findEntry(S.sel) : null;
    const inWeek = entries.filter(e => e.date >= S.week && e.date <= addDays(S.week, 6));
    const cpaleMin = inWeek.filter(e => e.kind === 'cpale' && e.timed).reduce((a, e) => a + (e.end - e.start), 0);
    const untimed = [...d.ip.items, ...d.plan].filter(it => it.date >= t && !it.done && !isTimed(it) && !it.removedAt);
    const missedCp = missedItems(d.plan, t), missedIn = d.ip.items.filter(p => p.date < t && !p.done);
    const nowMin = S.week === mondayOf(t) ? nowMinutes() : null;
    return P('Week plan',
      h('div', { class: 'tool', style: 'margin-top:0' },
        h('button', { 'aria-label': 'Previous week', onclick: () => go(-1) }, '‹'), h('b', { style: 'min-width:150px;text-align:center' }, weekLabel()), h('button', { 'aria-label': 'Next week', onclick: () => go(1) }, '›'),
        h('button', { onclick: () => go(0) }, 'This week'), h('span', { style: 'flex:1' }),
        h('button', { class: 'btn-primary', onclick: () => generate(7) }, entries.some(e => e.date >= S.week && e.date <= addDays(S.week, 6)) ? 'Re-plan this week' : 'Plan this week'),
        h('button', { onclick: () => generate(14) }, 'Plan 2 weeks'),
        h('button', { onclick: () => { S.adding = !S.adding; S.sel = ''; draw(); } }, '+ Add block'),
        h('button', { disabled: !S.undo.length, onclick: undo }, 'Undo')),
      h('p', { class: 'mut', style: 'margin:4px 0 8px' }, 'Drag a block to another time or day, or pull its bottom edge to change its length. Press a block for details, to tick it done, lock it, or delete it. Re-planning keeps ticked, locked and your own blocks.'),
      weekGrid({ week: S.week, cfg, classes: d.classes, term: d.term, entries, selKey: S.sel, today: t, nowMin, onSelect: key => { S.sel = S.sel === key ? '' : key; S.adding = false; draw(); }, onCommit: (e, change) => commitMove(e, change) }),
      h('div', { class: 'wk-legend' }, h('span', {}, h('i', { class: 'wk-rev' }), 'Reviews'), h('span', {}, h('i', { class: 'wk-study' }), 'Study block'), h('span', {}, h('i', { class: 'wk-cpale' }), 'CPALE'), h('span', {}, h('i', { class: 'wk-cls' }), 'Class'), h('span', {}, h('i', { class: 'wk-noaft' }), 'Not a study time')),
      cfg.cpaleMinWeekly && cpaleMin < cfg.cpaleMinWeekly * 60 && inWeek.length ? h('div', { class: 'overbudget', style: 'margin-top:8px' }, `Warning only: CPALE has ${hrs(cpaleMin)} planned this week, below your minimum of ${cfg.cpaleMinWeekly} h. INTEG time was not cut.`) : null,
      S.notes.length ? h('details', { class: 'more', style: 'margin-top:8px' }, h('summary', {}, `Notes from planning (${S.notes.length})`), ...S.notes.map(n => h('div', { class: 'mut' }, n))) : null,
      untimed.length ? h('div', { class: 'mut', style: 'margin-top:8px' }, `${untimed.length} older plan item${untimed.length === 1 ? ' has' : 's have'} no clock time, so ${untimed.length === 1 ? 'it is' : 'they are'} not on the grid. Re-planning replaces ${untimed.length === 1 ? 'it' : 'them'}.`) : null,
      S.adding ? addForm() : sel ? detailPanel(sel) : null,
      missedCp.length || missedIn.length ? h('div', { class: 'panel', style: 'margin-top:10px;border-color:var(--err)' },
        h('h3', {}, `Missed or unfinished (${missedCp.length + missedIn.length})`),
        ...[...missedCp.map(p => ['cpale', p]), ...missedIn.map(p => ['integ', p])].sort((a, b) => a[1].date.localeCompare(b[1].date)).map(([k, p]) => itemRow(k, p)),
        h('div', { class: 'tool' }, h('button', { onclick: () => generate(7) }, 'Re-plan from today'), h('span', { class: 'mut' }, 'Ticked work stays. A new plan looks at your current evidence.'))) : null);
  };

  const draw = () => {
    const block = activeBlock(d.blocks, today()), cfg = effCfg();
    root.replaceChildren(
      h('h1', {}, 'Planner'),
      h('p', { class: 'mut', style: 'margin-top:0' }, `One plan for INTEG and CPALE, drawn by the clock. ${block ? `Academic phase: ${block.name}. ` : ''}${cfg.integEnd ? `INTEG is first until ${cfg.integEnd}.` : 'INTEG has no end date yet, so it stays first.'} Start work from Study.`),
      weekPanel(),
      reviewsPanel(),
      settingsPanel());
  };
  try { await load(); draw(); } catch (e) { report(e, 'planner'); }
}
