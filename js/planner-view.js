// One planner for both tracks. Package 4.3.
// INTEG has the first claim until its end date. CPALE keeps a small daily slice and takes everything
// after that date. One Suggest button draws one preview with both tracks, and a day never passes its
// free hours without a warning. Old plans never reserve hours, so a new suggestion starts from free time.
import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, screenGroups, localISO } from './model.js';
import { buildEvidence, analyze } from './analytics.js';
import { recommend } from './reco.js';
import { generatePlan, planItems, mergePlan, missedItems, weekSummary, addDays, allocateDay, resolveIntegEnd, planTick, planUntick } from './planner.js';
import { buildIntegDays, dayLoad } from './plan-rules.js';
import { trackOf } from './track.js';
import { activeBlock } from './sprint2.js';
import { pullDueBeforeAssessment, dueStatus, dueByTopic, reviewPriority, reviewForecast, retentionStats, tuneFactor, normRecallCfg, placeDue, addCalendarDays } from './recall.js';
import { integTopics, subjectMastery, phasesFor, pickTopics } from './integ-topics.js';
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], hrs = m => (m / 60).toFixed(1) + ' h';
const STAT = { done: 'done', today: 'today', missed: 'missed', upcoming: '', unplanned: 'unplanned', none: '' };
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const dayLabel = date => `${DOW[new Date(date + 'T00:00:00Z').getUTCDay()]} ${date.slice(5)}`;

export async function plannerPage(root) {
  const S = { preview: null, horizon: 7 };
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
  const integInputs = () => {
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
    }).filter(x => x && (x.status === 'overdue' || x.status === 'due'));
    const lastStudied = {};
    for (const it of d.ip.items) if (it.done && it.date && it.subject) lastStudied[it.subject] = !lastStudied[it.subject] || it.date > lastStudied[it.subject] ? it.date : lastStudied[it.subject];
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
    const off = h('input', { type: 'checkbox', checked: cfg.sundaysOff !== false, 'aria-label': 'Sundays off' });
    off.addEventListener('change', () => save({ sundaysOff: off.checked }));
    const end = h('input', { type: 'date', value: cfg.integEnd || '', 'aria-label': 'INTEG ends on' });
    end.addEventListener('change', () => {
      const v = end.value.trim();
      if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('Enter a valid date, or leave it empty.', 'err'); draw(); return; }
      save({ integEnd: v });
    });
    const autoEnd = resolveIntegEnd({ cfg, term: d.term, assessments: integAssessments() });
    const tune = h('input', { type: 'checkbox', checked: cfg.recallTune !== false, 'aria-label': 'Adjust review gaps from my results' });
    tune.addEventListener('change', () => save({ recallTune: tune.checked }));
    return P('Plan settings',
      h('div', { class: 'field', style: 'margin-bottom:6px' }, h('span', {}, 'Hours you can study each day')),
      h('table', { class: 'daygrid' },
        h('tr', {}, h('th', {}, ''), ...DAY_ORDER.map(g => h('th', {}, DOW[g]))),
        h('tr', {}, h('td', {}, 'Hours'),
          ...DAY_ORDER.map(g => h('td', {}, (g === 0 && cfg.sundaysOff !== false)
            ? h('span', { class: 'mut' }, 'off')
            : numField(cfg.hours[g], 0, 16, 0.5, v => { const hh = [...cfg.hours]; hh[g] = v; save({ hours: hh }); }, DOW[g] + ' hours', 'h'))))),
      h('label', { class: 'field', style: 'margin-top:12px' }, off, h('span', { style: 'margin-left:8px' }, 'Sundays off (0 h)')),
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
      h('div', { class: 'mut', style: 'margin-top:10px' }, 'Classes from the INTEG class schedule reduce these hours inside the term. INTEG has the first claim until its end date. After that date CPALE takes every free hour. The CPALE weekly minimum is only a warning; it never cuts INTEG time.'));
  };

  // ---- reviews: what is already scheduled, how you are retaining, and topics that need re-reading ----
  const reviewsPanel = () => {
    const t = today(), cfg = d.cfg, rc = normRecallCfg(cfg), progById = Object.fromEntries(d.prog.map(x => [x.id, x]));
    const live = new Map(d.nodes.filter(n => n.kind === 'file' && !n.removedAt && n.track === 'integ').map(n => [n.id, n]));
    const dues = [...dueByTopic(d.recalls, progById).values()].filter(x => live.has(x.topicId));
    const fc = reviewForecast({ dues: dues.map(x => x.due), perMin: cfg.reviewMinutes, start: t, weeks: 8 });
    const st = retentionStats(d.recalls, rc), tf = tuneFactor(d.recalls, rc);
    const weekMin = cfg.hours.reduce((a, v, i) => a + (i === 0 && cfg.sundaysOff !== false ? 0 : v), 0) * 60;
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

  const horizonToggle = () => h('div', { class: 'tool' },
    h('button', { class: S.horizon === 7 ? 'on' : '', onclick: () => { S.horizon = 7; S.preview = null; draw(); } }, '7 days'),
    h('button', { class: S.horizon === 14 ? 'on' : '', onclick: () => { S.horizon = 14; S.preview = null; draw(); } }, '2 weeks'));

  // ---- one suggestion, both tracks ----
  const suggest = () => {
    const t = today(), cfg = effCfg(), { subjects, due } = subjectData(), inp = integInputs();
    const cp = generatePlan({ start: t, horizon: S.horizon, cfg, subjects, due, cS: d.cS, classes: d.classes, term: d.term });
    const integ = buildIntegDays({ start: t, horizon: S.horizon, cfg, classes: d.classes, term: d.term, subjects: SUBJECTS, ...inp, pick: pickTopics });
    S.preview = { cpale: planItems(cp.days, new Date().toISOString()), integ };
    draw();
  };
  const accept = () => run(async () => {
    const t = today(), now = new Date().toISOString();
    const { remove, add } = mergePlan(d.plan, S.preview.cpale, t);
    for (const p of remove) await db.del('plan', p.id);
    await db.putMany('plan', add);
    const end = addDays(t, S.horizon - 1);
    const keep = d.ip.items.filter(it => it.date < t || it.date > end || it.manual || it.done);
    const fresh = S.preview.integ.filter(x => x.subject && (x.topics.length || x.recalls.length)).map(x => ({
      id: `ip:${x.date}`, date: x.date, subject: x.subject, kind: 'integ-plan', done: false, manual: false,
      minutes: x.recalls.reduce((a, r) => a + r.minutes, 0) + x.topics.reduce((a, t) => a + t.minutes, 0),
      topics: x.topics.map(y => ({ id: y.id, name: y.name })), recalls: x.recalls.map(y => ({ id: y.id, name: y.name })), createdAt: now
    }));
    await db.put('settings', { key: 'integPlan', items: [...keep, ...fresh] });
    S.preview = null;
    toast('Plan saved');
  }, 'save plan');

  const minuteInput = (obj, label) => {
    const i = h('input', { type: 'number', min: 0, max: 600, step: 5, value: obj.minutes, style: 'width:72px', 'aria-label': 'Minutes for ' + label });
    i.addEventListener('change', () => { obj.minutes = Math.max(0, Math.min(600, Math.round((Number(i.value) || 0) / 5) * 5)); draw(); });
    return i;
  };

  const previewPanel = () => {
    const pv = S.preview, cfg = effCfg(), t = today();
    if (!pv) return null;
    const rows = Array.from({ length: S.horizon }, (_, i) => {
      const date = addDays(t, i), alloc = allocateDay({ cfg, date, classes: d.classes, term: d.term });
      const cpale = pv.cpale.filter(p => p.date === date), integ = pv.integ[i];
      const cpMin = cpale.reduce((a, p) => a + p.minutes, 0);
      // Read the INTEG total from the rows, so an edited minute shows at once. Leftover time stays free.
      const integMin = integ ? integ.recalls.reduce((a, r) => a + r.minutes, 0) + integ.topics.reduce((a, x) => a + x.minutes, 0) : 0;
      const total = cpMin + integMin, left = Math.max(0, alloc.freeMin - total);
      return h('div', { style: 'padding:8px 0;border-bottom:1px solid var(--line)' },
        h('div', { class: 'tool', style: 'margin:0 0 4px' },
          h('b', {}, dayLabel(date)),
          h('span', { class: 'mut' }, `${hrs(alloc.freeMin)} free${alloc.classMin ? ` · ${hrs(alloc.classMin)} class` : ''}${alloc.phase === 'cpale' ? ' · CPALE only' : ''}`),
          h('span', { class: total > alloc.freeMin ? 'recall-overdue' : 'mut' }, `${hrs(total)} planned${total > alloc.freeMin ? ' · over free time' : left >= 5 ? ` · ${hrs(left)} still free` : ''}`)),
        cpale.length ? cpale.map(p => h('div', { class: 'frow', style: 'align-items:center' },
          h('span', { class: 'mut' }, 'CPALE ·'),
          h('span', { style: 'flex:1' }, `${p.subject} · ${p.name} · ${p.label}`),
          minuteInput(p, p.name), h('span', { class: 'mut' }, 'min'),
          h('button', { 'aria-label': 'Remove ' + p.name, onclick: () => { pv.cpale = pv.cpale.filter(x => x !== p); draw(); } }, '✕'))) : null,
        integ && integ.subject ? h('div', {},
          h('div', { class: 'tool', style: 'margin:4px 0' }, h('span', { class: 'chip2' }, `INTEG · ${integ.subject}`), h('span', { class: 'mut' }, integ.reason)),
          ...integ.recalls.map(r => h('div', { class: 'frow' }, h('span', { class: 'mut' }, 'Recall ·'), h('span', { style: 'flex:1' }, r.name), h('b', {}, r.minutes + ' min'))),
          ...integ.topics.map(tp => h('div', { class: 'frow', style: 'align-items:center' },
            h('span', { class: 'mut' }, 'Topic ·'), h('span', { style: 'flex:1' }, tp.name), minuteInput(tp, tp.name), h('span', { class: 'mut' }, 'min'),
            h('button', { 'aria-label': 'Remove ' + tp.name, onclick: () => { integ.topics = integ.topics.filter(x => x !== tp); integ.totalMin = integ.recalls.reduce((a, r) => a + r.minutes, 0) + integ.topics.reduce((a, x) => a + x.minutes, 0); draw(); } }, '✕'))))
          : h('div', { class: 'mut', style: 'margin:4px 0' }, integ ? integ.note : 'No INTEG work this day.'),
        integ && integ.subject && !integ.topics.length && !integ.recalls.length ? h('div', { class: 'mut' }, integ.note) : null);
    });
    return h('div', { class: 'panel', style: 'margin-top:10px' }, h('h3', {}, 'Suggested plan (not saved yet)'),
      ...rows,
      h('div', { class: 'mut', style: 'margin-top:8px' }, 'Edit the minutes or remove a row before you save. Each day is chosen by need: class today, class yesterday, class tomorrow, nearest assessment, then the weakest subject. Due recalls come first.'),
      h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: accept }, 'Accept and save this plan'), h('button', { onclick: () => { S.preview = null; draw(); } }, 'Discard')));
  };

  const itemRow = (track, it) => {
    const done = h('input', { type: 'checkbox', checked: !!it.done, 'aria-label': 'Done: ' + (it.subject || '') });
    const remove = track === 'cpale'
      ? () => run(() => db.del('plan', it.id), 'remove plan item')
      : () => run(async () => { await db.put('settings', { key: 'integPlan', items: d.ip.items.filter(x => x.id !== it.id) }); }, 'remove integ item');
    // An INTEG tick writes the work to each topic's Tracker record: the minutes and the plan date.
    const tickTopics = async on => {
      for (const t of it.topics || []) {
        const cur = await db.get('progress', t.id);
        const rec = cur || { id: t.id };
        // A tick is work done today, so the topic stops counting as idle in the Tracker.
        const next = on ? { ...planTick(rec, it), updatedAt: new Date().toISOString() } : { ...planUntick(rec, it) };
        // The first review is scheduled for the next study day, so nobody has to remember to start it.
        const reviewed = d.recalls.some(r => r.topicId === t.id && r.status === 'completed');
        if (on && !reviewed && !rec.firstRecallDue) { next.firstRecallDue = placeDue(today(), 1); next.firstRecallFrom = it.id; }
        if (!on && rec.firstRecallFrom === it.id) { delete next.firstRecallDue; delete next.firstRecallFrom; }
        await db.put('progress', next);
      }
    };
    done.addEventListener('change', track === 'cpale'
      ? () => run(() => db.put('plan', { ...it, done: done.checked }), 'plan item')
      : () => run(async () => { await db.put('settings', { key: 'integPlan', items: d.ip.items.map(x => (x.id === it.id ? { ...x, done: done.checked } : x)) }); await tickTopics(done.checked); }, 'integ done'));
    const min = h('input', { type: 'number', min: 0, max: 600, step: 5, value: it.minutes, style: 'width:72px', 'aria-label': 'Minutes for ' + it.date });
    min.addEventListener('change', () => {
      const v = Math.max(0, Math.min(600, Math.round((Number(min.value) || 0) / 5) * 5));
      track === 'cpale' ? run(() => db.put('plan', { ...it, minutes: v }), 'plan minutes')
        : run(async () => { await db.put('settings', { key: 'integPlan', items: d.ip.items.map(x => (x.id === it.id ? { ...x, minutes: v } : x)) }); }, 'integ minutes');
    });
    const what = track === 'cpale' ? `${it.subject} · ${it.name}` : `${it.subject} · ${(it.topics || []).map(x => x.name).join(', ') || 'study'}${(it.recalls || []).length ? ' · recall: ' + it.recalls.map(x => x.name).join(', ') : ''}`;
    const start = track === 'cpale' ? `#/study?subj=${encodeURIComponent(it.subject)}&gid=${encodeURIComponent(it.gid || '')}`
      : `#/study?track=integ&subj=${encodeURIComponent(it.subject)}&note=${encodeURIComponent(it.subject + ' INTEG study' + ((it.topics || []).length ? ': ' + it.topics.map(x => x.name).join(', ') : ''))}`;
    return h('div', { class: 'plan-item' }, done, h('b', { style: 'min-width:48px' }, it.date.slice(5)), h('span', { class: track === 'cpale' ? 'mut' : '' }, what), min,
      h('span', { class: 'mut' }, 'min'), h('a', { class: 'btnlink', href: start }, 'Start'), h('button', { 'aria-label': 'Remove plan item', onclick: remove }, '×'));
  };

  const planPanel = () => {
    const t = today(), horizonDates = Array.from({ length: S.horizon }, (_, i) => addDays(t, i));
    const savedCp = d.plan.filter(p => p.date >= t), savedIn = d.ip.items.filter(p => p.date >= t);
    const missedCp = missedItems(d.plan, t), missedIn = d.ip.items.filter(p => p.date < t && !p.done);
    // A day's saved minutes must fit the free hours. Warn, never silently trim.
    const over = horizonDates.map(date => dayLoad({
      date, cfg: effCfg(), classes: d.classes, term: d.term,
      cpaleMin: savedCp.filter(p => p.date === date).reduce((a, p) => a + (p.minutes || 0), 0),
      integMin: savedIn.filter(p => p.date === date).reduce((a, p) => a + (p.minutes || 0), 0)
    })).filter(x => x.overMin > 0);
    const ws = weekSummary({ today: t, cfg: effCfg(), sessions: d.sessions, plan: [...d.plan, ...savedIn], classes: d.classes, term: d.term, horizon: S.horizon });
    const byDate = new Map();
    for (const p of savedCp) (byDate.get(p.date) || byDate.set(p.date, []).get(p.date)).push(['cpale', p]);
    for (const p of savedIn) (byDate.get(p.date) || byDate.set(p.date, []).get(p.date)).push(['integ', p]);
    return P('Plan', horizonToggle(),
      over.length ? h('div', { class: 'overbudget', style: 'border:1px solid var(--err);padding:8px;margin-bottom:8px' },
        h('strong', {}, 'A day is over its free hours'),
        h('p', { class: 'mut' }, `${over.map(x => `${x.date.slice(5)} is ${hrs(x.overMin)} over`).join(', ')}. Lower some minutes, or raise the hours in Plan settings.`)) : null,
      ws.weeklyShortfallMin ? h('div', { class: 'overbudget', style: 'margin-bottom:8px' }, `Warning only: CPALE is ${hrs(ws.weeklyShortfallMin)} below your weekly minimum in this window. INTEG time was not cut.`) : null,
      h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: suggest }, savedCp.length || savedIn.length ? 'Re-plan from today' : `Suggest a plan for the next ${S.horizon} days`),
        h('span', { class: 'mut' }, 'Saving replaces future unfinished items only. Past and ticked items are kept.')),
      previewPanel(),
      missedCp.length || missedIn.length ? h('div', { class: 'panel', style: 'margin-top:10px;border-color:var(--err)' },
        h('h3', {}, `Missed or unfinished (${missedCp.length + missedIn.length})`),
        ...[...missedCp.map(p => ['cpale', p]), ...missedIn.map(p => ['integ', p])].sort((a, b) => a[1].date.localeCompare(b[1].date)).map(([k, p]) => itemRow(k, p)),
        h('div', { class: 'tool' }, h('button', { onclick: suggest }, 'Re-plan from today'), h('span', { class: 'mut' }, 'Ticked work stays. A new plan looks at your current evidence.'))) : null,
      h('h3', { style: 'margin-top:14px' }, 'Saved plan'),
      byDate.size ? [...byDate.keys()].sort().map(date => {
        const alloc = allocateDay({ cfg: effCfg(), date, classes: d.classes, term: d.term });
        return h('div', { style: 'margin:6px 0' }, h('div', { class: 'mut' }, `${dayLabel(date)} · ${hrs(alloc.freeMin)} free · INTEG ${hrs(alloc.integTargetMin)} · CPALE ${hrs(alloc.cpaleTargetMin)}`),
          ...byDate.get(date).map(([k, p]) => itemRow(k, p)));
      }) : h('p', { class: 'mut' }, 'No saved plan yet. Press Suggest, then accept it.'),
      h('details', { class: 'more', style: 'margin-top:10px' }, h('summary', {}, `This week (${S.horizon} days)`),
        h('div', { class: 'mut' }, `Free after classes ${hrs(ws.free)} · INTEG target ${hrs(ws.integTarget)} · CPALE target ${hrs(ws.target)} · logged ${hrs(ws.actual)}`),
        h('table', {}, h('tr', {}, ['Day', 'Class', 'Free', 'Planned', 'Done', 'Logged', 'Status'].map(x => h('th', {}, x))),
          ws.rows.map(r => h('tr', {}, h('td', {}, dayLabel(r.date)), h('td', {}, r.classMin ? hrs(r.classMin) : '–'), h('td', {}, hrs(r.avail)), h('td', {}, r.planned ? hrs(r.planned) : '–'), h('td', {}, r.planned ? hrs(r.doneMin) : '–'), h('td', {}, r.actual ? hrs(r.actual) : '–'),
            h('td', { style: r.status === 'missed' ? 'color:var(--err)' : r.status === 'done' ? 'color:var(--ac)' : '' }, STAT[r.status]))))));
  };

  const draw = () => {
    const block = activeBlock(d.blocks, today()), cfg = effCfg();
    root.replaceChildren(
      h('h1', {}, 'Planner'),
      h('p', { class: 'mut', style: 'margin-top:0' }, `One plan for INTEG and CPALE. ${block ? `Academic phase: ${block.name}. ` : ''}${cfg.integEnd ? `INTEG is first until ${cfg.integEnd}.` : 'INTEG has no end date yet, so it stays first.'} Start work from Study.`),
      settingsPanel(),
      reviewsPanel(),
      planPanel());
  };
  try { await load(); draw(); } catch (e) { report(e, 'planner'); }
}
