import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, screenGroups, localISO, overall, nodeTrack } from './model.js';
import { buildEvidence, analyze } from './analytics.js';
import { recommend } from './reco.js';
import { generatePlan, planItems, mergePlan, missedItems, weekSummary, addDays, mondayOf, weekdayOf, integBudgetFor, freeHours, allocateDay, allocateDays } from './planner.js';
import { buildIntegPlan, rankSubjects } from './integ-plan.js';
import { trackOf, typeAverage } from './track.js';
import { activeBlock } from './sprint2.js';
import { pullDueBeforeAssessment, dueStatus } from './recall.js';
import { integTopics, subjectMastery, pickTopics, phasesFor } from './integ-topics.js';
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], hrs = m => (m / 60).toFixed(1) + ' h';
const STAT = { done: 'done', today: 'today', missed: 'missed', upcoming: '', unplanned: 'unplanned', none: '' };

export async function plannerPage(root) {
  const S = { preview: null, removed: false, form: null, view: 'plan', horizon: 7, scope: 'cpale', ihorizon: 7, ipreview: null };
  let d;
  const today = () => localISO();
  const load = async () => {
    d = { nodes: await db.all('nodes'), rounds: await db.all('rounds'), screenings: await db.all('screenings'), assessments: await db.all('assessments'), rows: await db.all('assessmentRows'), prog: await db.all('progress'),
      types: await db.assessTypes(), cS: await db.screenCfg(), cA: await db.analyticsCfg(), cfg: await db.planCfg(), sessions: await db.all('sessions'), plan: await db.all('plan'),
      classes: await db.all('classes'), recalls: await db.all('recalls'), term: (await db.get('settings', 'integTerm')) || { start: '', end: '' }, blocks: await db.blocksCfg(), phCfg: (await db.get('settings', 'integPhases')) || {} };
    const savedIp = (await db.get('settings', 'integPlan')) || {};
    d.ip = { items: Array.isArray(savedIp.items) ? savedIp.items : [], mode: savedIp.mode === 'weakest' ? 'weakest' : 'order', order: Array.isArray(savedIp.order) && savedIp.order.length ? savedIp.order : [...SUBJECTS] };
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const P = (title, ...k) => h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, title), ...k);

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

  const settingsPanel = () => {
    const { cfg } = d, save = patch => run(() => db.put('settings', { key: 'plan', ...cfg, ...patch }), 'plan settings');
    const num = (val, min, max, int, onOk, label, unit = '') => {
      const i = h('input', { type: 'number', min, max, step: int ? 1 : 0.5, value: val, class: 'num', 'aria-label': label });
      i.addEventListener('change', () => { const v = Number(i.value); if (i.value.trim() === '' || !Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) { toast(`${label}: enter ${int ? 'a whole number' : 'a number'} from ${min} to ${max}.`, 'err'); draw(); return; } onOk(v); });
      return h('span', { class: 'numwrap' }, i, unit ? h('span', { class: 'unit' }, unit) : null);
    };
    const order = [1, 2, 3, 4, 5, 6, 0];
    const splitMode = h('div', { class: 'tool' },
      h('button', { class: cfg.splitMode === 'auto' ? 'on' : '', onclick: () => save({ splitMode: 'auto' }) }, 'Auto split'),
      h('button', { class: cfg.splitMode === 'manual' ? 'on' : '', onclick: () => save({ splitMode: 'manual' }) }, 'Manual split'));
    const manualSplit = h('table', { class: 'daygrid manual-split' },
      h('tr', {}, h('th', {}, 'Track'), ...order.map(g => h('th', {}, DOW[g]))),
      h('tr', {}, h('td', {}, 'CPALE'), ...order.map(g => h('td', {}, num(cfg.cpaleManual[g], 0, 16, false, v => { const a = [...cfg.cpaleManual]; a[g] = v; save({ cpaleManual: a }); }, DOW[g] + ' manual CPALE hours', 'h')))),
      h('tr', {}, h('td', {}, 'INTEG'), ...order.map(g => h('td', {}, num(cfg.integManual[g], 0, 16, false, v => { const a = [...cfg.integManual]; a[g] = v; save({ integManual: a }); }, DOW[g] + ' manual INTEG hours', 'h')))));
    return P('Plan settings',
      h('div', { class: 'field', style: 'margin-bottom:6px' }, h('span', {}, 'Hours available on each day')),
      h('table', { class: 'daygrid' },
        h('tr', {}, ...[h('th', {}, ''), ...order.map(g => h('th', {}, DOW[g]))]),
        h('tr', {}, h('td', {}, 'Hours'), ...order.map(g => h('td', {}, num(cfg.hours[g], 0, 16, false, v => { const hh = [...cfg.hours]; hh[g] = v; save({ hours: hh }); }, DOW[g] + ' hours', 'h'))))),
      h('div', { class: 'fieldgrid', style: 'margin-top:16px' },
        h('label', { class: 'field' }, h('span', {}, 'Days per subject block'), num(cfg.blockDays, 1, 14, true, v => save({ blockDays: v }), 'Block days', 'days')),
        h('label', { class: 'field' }, h('span', {}, 'Spaced-review minutes a day'), num(cfg.reviewMinutes, 0, 240, true, v => save({ reviewMinutes: v }), 'Review minutes', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Focus note topics a day'), num(cfg.focus, 1, 8, true, v => save({ focus: v }), 'Focus note topics'))),
      h('div', { class: 'mut', style: 'margin-top:12px' }, 'Defaults are placeholders: weekdays 3 h, Saturday 4 h, Sunday 2 h. Set your real availability, and 0 for days off.'),
      h('div', { class: 'mut', style: 'margin-top:6px' }, 'Classes from INTEG reduce these hours. The plan uses only the free hours after classes, inside the class term.'),
      h('div', { class: 'fieldgrid', style: 'margin-top:16px' },
        h('label', { class: 'field' }, h('span', {}, 'CPALE minimum per day (h)'), num(cfg.cpaleFloor, 0, 16, false, v => save({ cpaleFloor: v }), 'CPALE minimum per day', 'h')),
        h('label', { class: 'field' }, h('span', {}, 'CPALE minimum per week (h)'), num(cfg.cpaleMinWeekly, 0, 112, false, v => save({ cpaleMinWeekly: v }), 'CPALE minimum per week', 'h'))),
      h('div', { class: 'mut', style: 'margin-top:6px' }, 'Defaults are 1 hour each day and 5 hours per week. The daily minimum is protected first; the weekly minimum is a target that the planner reports honestly when classes or availability leave too little time.'),
      h('div', { class: 'field', style: 'margin-top:14px' }, h('span', {}, 'How should available study time be split?'), splitMode),
      cfg.splitMode === 'auto'
        ? h('div', {},
          h('div', { class: 'fieldgrid', style: 'margin-top:10px' }, h('label', { class: 'field' }, h('span', {}, 'INTEG daily request (h)'), num(cfg.integBudget, 0, 16, false, v => save({ integBudget: v }), 'INTEG daily request', 'h'))),
          h('div', { class: 'field', style: 'margin-top:10px' }, h('span', {}, `INTEG request for this week (from ${mondayOf(today())})`),
            num(integBudgetFor(cfg, today()), 0, 16, false, v => save({ integOverrides: { ...(cfg.integOverrides || {}), [mondayOf(today())]: v } }), 'INTEG weekly override', 'h'),
            h('button', { onclick: () => run(async () => { const next = { ...(cfg.integOverrides || {}) }; delete next[mondayOf(today())]; await db.put('settings', { key: 'plan', ...cfg, integOverrides: next }); }, 'clear override') }, 'Clear override')),
          h('div', { class: 'mut', style: 'margin-top:6px' }, 'Auto protects the CPALE daily and weekly minimums, then assigns INTEG up to its request. Any remaining free hours go to CPALE.'))
        : h('div', { class: 'manual-split-wrap' }, h('p', { class: 'mut' }, 'Enter the weekly weekday hours for each track. These are requests; if a day exceeds the time left after classes, the Planner flags it and lets you choose what to trim.'), manualSplit));
  };

  const horizonToggle = () => h('div', { class: 'tool' },
    h('button', { class: S.horizon === 7 ? 'on' : '', onclick: () => { S.horizon = 7; draw(); } }, '7 days'),
    h('button', { class: S.horizon === 14 ? 'on' : '', onclick: () => { S.horizon = 14; draw(); } }, '2 weeks'));
  const weekPanel = () => {
    const ws = weekSummary({ today: today(), cfg: d.cfg, sessions: d.sessions, plan: d.plan, classes: d.classes, term: d.term, horizon: S.horizon });
    return P(`Next ${S.horizon} days (from ${ws.monday})`, horizonToggle(),
      h('div', { class: 'mut' }, `Targets: CPALE ${hrs(ws.target)} · INTEG ${hrs(ws.integTarget)} · total free after classes ${hrs(ws.free)}.`),
      ws.weeklyShortfallMin ? h('div', { class: 'overbudget', style: 'margin-top:8px' }, `CPALE weekly minimum is short by ${hrs(ws.weeklyShortfallMin)} after availability and class time.`) : null,
      h('div', {}, `Logged ${hrs(ws.actual)} of CPALE target ${hrs(ws.target)} · classes ${hrs(ws.classes)} · planned ${hrs(ws.planned)}`),
      h('table', {}, h('tr', {}, ['Day', 'Class', 'Free', 'Planned', 'Done (ticked)', 'Logged', 'Status'].map(x => h('th', {}, x))),
        ws.rows.map(r => h('tr', {}, h('td', {}, `${DOW[new Date(r.date + 'T00:00:00Z').getUTCDay()]} ${r.date.slice(5)}`), h('td', {}, r.classMin ? hrs(r.classMin) : '–'), h('td', {}, hrs(r.avail)), h('td', {}, r.planned ? hrs(r.planned) : '–'), h('td', {}, r.planned ? hrs(r.doneMin) : '–'), h('td', {}, r.actual ? hrs(r.actual) : '–'),
          h('td', { style: r.status === 'missed' ? 'color:var(--err)' : r.status === 'done' ? 'color:var(--ac)' : '' }, STAT[r.status])))),
      h('div', { class: 'mut' }, 'Free = your available hours minus classes. Logged = study-log sessions that day. Done = plan items you ticked. Past days with unfinished items show as missed.'));
  };

  const planPanel = () => {
    const t = today(), upcoming = d.plan.filter(p => p.date >= t).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)), missed = missedItems(d.plan, t).sort((a, b) => a.date.localeCompare(b.date));
    const plannedDays = allocateDays({ cfg: d.cfg, dates: Array.from({ length: S.horizon }, (_, i) => addDays(t, i)), classes: d.classes, term: d.term, cpalePlan: d.plan, integPlan: d.ip.items });
    const over = plannedDays.filter(a => a.overBudget).map(alloc => ({ date: alloc.date, alloc }));
    const weeklyShort = plannedDays.filter(a => a.weeklyShortfallMin > 0);
    const trimManualInteg = () => {
      const next = [...d.cfg.integManual];
      for (const { date, alloc } of over) next[weekdayOf(date)] = Math.min(next[weekdayOf(date)], alloc.integRoomMin / 60);
      run(() => db.put('settings', { key: 'plan', ...d.cfg, integManual: next }), 'trim manual INTEG');
    };
    const trimManualCpale = () => {
      const next = [...d.cfg.cpaleManual];
      for (const { date } of over) next[weekdayOf(date)] = Math.min(next[weekdayOf(date)], d.cfg.cpaleFloor);
      run(() => db.put('settings', { key: 'plan', ...d.cfg, cpaleManual: next }), 'trim manual CPALE');
    };
    const suggest = () => { const { subjects, due } = subjectData(); S.preview = generatePlan({ start: t, horizon: S.horizon, cfg: d.cfg, subjects, due, cS: d.cS, classes: d.classes, term: d.term, cpalePlan: d.plan }); draw(); };
    const accept = () => { const { remove, add } = mergePlan(d.plan, planItems(S.preview.days, new Date().toISOString()), t); run(async () => { for (const p of remove) await db.del('plan', p.id); await db.putMany('plan', add); S.preview = null; toast('Plan saved'); }, 'save plan'); };
    const item = p => { const c = h('input', { type: 'checkbox', 'aria-label': 'Done' }); c.checked = p.done; c.addEventListener('change', () => run(() => db.put('plan', { ...p, done: c.checked }), 'plan item'));
      const min = h('input', { type: 'number', min: 0, max: 600, step: 5, value: p.minutes, style: 'width:72px', 'aria-label': 'Minutes for ' + p.name });
      min.addEventListener('change', () => { const v = Math.max(0, Math.min(600, Number(min.value) || 0)); run(() => db.put('plan', { ...p, minutes: v }), 'plan minutes'); });
      return h('div', { class: 'frow', style: 'align-items:center' }, c, h('span', {}, `${p.date.slice(5)} · ${p.subject} · ${p.name} · ${p.label}`), min, h('span', { class: 'mut' }, 'min'), h('a', { class:'btnlink', href:`#/study?subj=${encodeURIComponent(p.subject)}&gid=${encodeURIComponent(p.gid || '')}` }, 'Start study'), h('button', { onclick: () => run(() => db.del('plan', p.id), 'remove plan item') }, '✕')); };
    const previewRow = (day, row, review) => {
      const min = h('input', { type: 'number', min: 0, max: 600, step: 5, value: row.minutes, style: 'width:72px', 'aria-label': 'Suggested minutes for ' + row.name });
      min.addEventListener('change', () => { row.minutes = Math.max(0, Math.min(600, Number(min.value) || 0)); draw(); });
      const remove = () => { if (review) day.reviews = day.reviews.filter(x => x !== row); else day.items = day.items.filter(x => x !== row); draw(); };
      return h('div', { class: 'frow', style: 'align-items:center' }, h('span', {}, `${review ? 'Spaced review' : row.label} · ${row.name}`), min, h('span', { class: 'mut' }, 'min'), h('button', { 'aria-label': 'Remove ' + row.name, onclick: remove }, '✕'));
    };
    const pv = S.preview;
    return P('Plan', horizonToggle(),
      d.cfg.splitMode === 'manual' && over.length ? h('div', { class: 'overbudget', style: 'border:1px solid var(--err);padding:8px;margin-bottom:8px' },
        h('strong', {}, 'Manual requests exceed free time'),
        h('p', { class: 'mut' }, `The requested CPALE and INTEG hours exceed time left after classes on ${over.length} day(s). Actual targets are capped. Choose which request to reduce; the CPALE minimum stays protected.`),
        h('div', { class: 'tool' }, h('button', { onclick: trimManualInteg }, 'Trim INTEG to fit'), h('button', { onclick: trimManualCpale }, 'Reduce CPALE to its minimum'))) : null,
      d.cfg.splitMode === 'auto' && over.length ? h('div', { class: 'overbudget', style: 'border:1px solid var(--err);padding:8px;margin-bottom:8px' }, h('strong', {}, 'Over budget this week'), h('p', { class: 'mut' }, `The INTEG request plus the CPALE minimum exceeds free hours on ${over.length} day(s). Auto protects the CPALE minimum and caps INTEG. Reduce the saved request to clear the warning.`), h('button', { onclick: () => { const overrides = { ...(d.cfg.integOverrides || {}) }; for (const x of over) { const mon = mondayOf(x.date), cap = x.alloc.integRoomMin / 60; overrides[mon] = Math.min(Number.isFinite(Number(overrides[mon])) ? Number(overrides[mon]) : d.cfg.integBudget, cap); } run(() => db.put('settings', { key: 'plan', ...d.cfg, integOverrides: overrides }), 'trim integ'); } }, 'Trim INTEG to fit')) : null,
      weeklyShort.length ? h('div', { class: 'overbudget', style: 'margin-bottom:8px' }, `CPALE weekly minimum is short by ${hrs(weeklyShort.reduce((a, x) => a + x.weeklyShortfallMin, 0))} in this plan window. ${d.cfg.splitMode === 'manual' ? 'Increase CPALE hours in Manual split settings.' : 'Classes and availability leave too little time, so the shortfall is shown honestly.'}`) : null,
      h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: suggest }, upcoming.length ? 'Re-plan from today' : `Suggest a plan for the next ${S.horizon} days`), h('span', { class: 'mut' }, 'Saving replaces only future unfinished items. Past and ticked items are kept.')),
      pv ? h('div', { class: 'panel', style: 'margin-bottom:8px' }, h('h2', {}, 'Suggested plan (not saved yet)'),
        pv.days.length ? [...pv.days.map(day => h('div', { style: 'margin:6px 0' }, h('b', {}, `${DOW[new Date(day.date + 'T00:00:00Z').getUTCDay()]} ${day.date.slice(5)} · ${hrs(day.hours * 60)} free${day.classMin ? ` (${hrs(day.classMin)} class)` : ''}${day.subject ? ' · ' + day.subject : ''}`),
          ...day.items.map(i => previewRow(day, i, false)), ...day.reviews.map(r => previewRow(day, r, true)),
          !day.items.length && !day.reviews.length ? h('div', { class: 'mut' }, 'Nothing to study: every note topic is at or above Strong.') : null)),
          h('div', { class: 'mut' }, 'Edit the minutes or remove a row before you save.'),
          h('div', { class: 'mut' }, `Subject time split by need: ${pv.shares.map(s => `${s.subject} ${(100 * s.share).toFixed(0)}%`).join(' · ') || 'none'}. Note topics are ranked by (Strong cut-off minus score) x notes files, with less priority for time already planned. Unrated note topics count as if at the Weak cut-off. This is a suggestion, not a prediction.`),
          h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: accept }, 'Accept and save this plan'), h('button', { onclick: () => { S.preview = null; draw(); } }, 'Discard'))]
          : h('div', { class: 'mut' }, `No free study days in the next ${S.horizon} days. Set your available hours in Plan settings, or check the class term.`)) : null,
      missed.length ? h('div', { class: 'panel', style: 'margin-bottom:8px;border-color:var(--err)' }, h('h2', {}, `Missed or unfinished (${missed.length})`), ...missed.map(item),
        h('div', { class: 'mut' }, 'Recovery: tick what you did anyway, remove what no longer matters, then Re-plan from today. The new plan re-ranks everything from your current evidence, so missed work is not simply repeated.')) : null,
      upcoming.length ? [h('h2', {}, 'Saved plan'), ...upcoming.map(item)] : h('div', { class: 'mut' }, 'No saved plan yet.'));
  };

  const allocPanel = () => {
    const { subjects } = subjectData(), t = today(), from = addDays(t, -6), by = {};
    for (const s of d.sessions) if (!s.removedAt && s.date >= from && s.date <= t) by[s.subject] = (by[s.subject] || 0) + s.minutes;
    const plannedBy = {}; for (const p of d.plan) if (p.date >= t && p.date <= addDays(t, 6)) plannedBy[p.subject] = (plannedBy[p.subject] || 0) + p.minutes;
    const gp = generatePlan({ start: t, cfg: d.cfg, subjects, due: [], cS: d.cS, classes: d.classes, term: d.term, horizon: S.horizon, cpalePlan: d.plan });
    return P('Time allocation by subject', h('table', {}, h('tr', {}, ['Subject', 'Share of need', 'Planned (next 7 days)', 'Logged (last 7 days)'].map(x => h('th', {}, x))),
      SUBJECTS.map(s => { const sh = gp.shares.find(x => x.subject === s); return h('tr', {}, h('td', {}, s), h('td', {}, sh ? (100 * sh.share).toFixed(0) + '%' : '–'), h('td', {}, plannedBy[s] ? hrs(plannedBy[s]) : '–'), h('td', {}, by[s] ? hrs(by[s]) : '–')); })),
      h('div', { class: 'mut' }, 'Share of need = each subject\'s total (Strong cut-off minus score) x notes files, as a percent of all subjects with something left to improve. Subjects with no topics yet show a dash.'));
  };

  // One planner, two scopes. The INTEG side keeps the existing rule: INTEG takes its budget
  // after classes, and the CPALE floor stays free. Classes only reduce hours inside the term.
  const integPanel = () => {
    const t = today(), horizon = S.ihorizon, ip = d.ip;
    const by = new Map();
    for (const r of d.rows) (by.get(r.assessmentId) || by.set(r.assessmentId, []).get(r.assessmentId)).push(r);
    const scoreMap = new Map(d.assessments.filter(a => !a.removedAt).map(a => [a.id, overall(by.get(a.id) || []).score]));
    const subjectAvg = id => typeAverage(d.assessments.filter(a => !a.removedAt && trackOf(a) === 'integ' && a.subject === id).map(a => scoreMap.get(a.id))).avg;
    const progById = Object.fromEntries(d.prog.map(x => [x.id, x]));
    const topicsOf = id => integTopics(d.nodes, progById, id, phasesFor(d.phCfg, id), t);
    // Rank by the tracker's topic mastery when a subject has topics, else by logged results.
    const subjectScore = id => { const m = subjectMastery(topicsOf(id)); return m != null ? m : subjectAvg(id); };
    const scores = Object.fromEntries(SUBJECTS.map(id => [id, subjectScore(id)]));
    const topicsBySubject = Object.fromEntries(SUBJECTS.map(id => [id, topicsOf(id)]));
    const endDay = addDays(t, horizon - 1), inWindow = i => i.date >= t && i.date <= endDay;
    const ranked = rankSubjects({ subjects: SUBJECTS, scores, mode: ip.mode, order: ip.order });
    const order = [...ip.order.filter(id => SUBJECTS.includes(id)), ...SUBJECTS.filter(id => !ip.order.includes(id))];
    const saveIp = patch => { S.ipreview = null; run(async () => { await db.put('settings', { key: 'integPlan', ...ip, ...patch }); }, 'integ plan'); };
    const gen = () => { S.ipreview = buildIntegPlan({ start: t, horizon, cfg: d.cfg, classes: d.classes, term: d.term, subjects: SUBJECTS, scores, order, mode: ip.mode, cpalePlan: d.plan, now: new Date().toISOString(), topicsBySubject, keep: ip.items.filter(i => inWindow(i) && (i.manual || i.done)) }); draw(); };
    // Items you edited or ticked stay; everything else in the window is replaced by the accepted suggestion.
    const accept = () => run(async () => { const keepOld = ip.items.filter(i => !inWindow(i) || i.manual || i.done); await db.put('settings', { key: 'integPlan', ...ip, items: [...keepOld, ...S.ipreview.items] }); S.ipreview = null; toast('INTEG plan saved'); }, 'save integ plan');
    const move = (i, delta) => { const a = [...order]; const j = i + delta; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; saveIp({ order: a }); };
    const saved = ip.items.filter(inWindow).sort((a, b) => a.date.localeCompare(b.date) || a.subject.localeCompare(b.subject));
    const dueRecalls = d.recalls.filter(r => r.status === 'completed').reduce((latest, r) => {
      const old = latest.get(r.topicId), order = old ? String(r.completedAt).localeCompare(String(old.completedAt)) || String(r.createdAt).localeCompare(String(old.createdAt)) : 1;
      if (!old || order > 0) latest.set(r.topicId, r); return latest;
    }, new Map());
    const recallQueue = [...dueRecalls.values()].map(r => {
      const topic = d.nodes.find(n => n.id === r.topicId && n.kind === 'file' && nodeTrack(n) === 'integ' && !n.removedAt);
      if (!topic || !r.nextDue) return null;
      const events = d.assessments.filter(a => !a.removedAt && trackOf(a) === 'integ' && a.subject === topic.subject && a.date && d.rows.some(x => x.assessmentId === a.id && x.groupId === topic.id)).map(a => ({ topicId: topic.id, date: a.date }));
      const due = pullDueBeforeAssessment(r.nextDue, events, topic.id, t, r.completedAt || t), status = dueStatus(due, t);
      return status === 'overdue' || status === 'due' ? { topic, due, status, subject: topic.subject } : null;
    }).filter(Boolean).sort((a, b) => (a.status === b.status ? 0 : a.status === 'overdue' ? -1 : 1) || a.due.localeCompare(b.due) || a.subject.localeCompare(b.subject));
    // One editor for a suggested or saved item: subject, minutes and topics can all be overridden by hand.
    const editor = (i, apply) => {
      const n = Math.min(4, Math.max(1, Math.round(i.minutes / 30)));
      const subj = h('select', { 'aria-label': 'Subject for ' + i.date }, SUBJECTS.map(id => h('option', { value: id, selected: id === i.subject }, id)));
      subj.addEventListener('change', () => apply({ subject: subj.value, topics: pickTopics(topicsOf(subj.value), n).map(x => ({ id: x.id, name: x.name })), manual: true }));
      const min = h('input', { type: 'number', min: 5, step: 5, value: String(i.minutes), style: 'width:70px', 'aria-label': 'Minutes for ' + i.date });
      min.addEventListener('change', () => { const v = Math.round(Number(min.value) / 5) * 5; if (!(v >= 5)) { toast('Minutes must be at least 5.', 'err'); draw(); return; } apply({ minutes: v, manual: true }); });
      const have = new Set((i.topics || []).map(x => x.id));
      const addable = topicsOf(i.subject).filter(x => !have.has(x.id));
      const add = h('select', { 'aria-label': 'Add a topic to ' + i.date }, h('option', { value: '' }, '+ topic'), addable.map(x => h('option', { value: x.id }, `${x.name} · ${Math.round(x.score)}%`)));
      add.addEventListener('change', () => { const x = addable.find(y => y.id === add.value); if (x) apply({ topics: [...(i.topics || []), { id: x.id, name: x.name }], manual: true }); });
      const chips = (i.topics || []).map(x => h('span', { class: 'chip2' }, x.name + ' ',
        h('button', { class: 'trk-x', 'aria-label': 'Remove topic ' + x.name, onclick: () => apply({ topics: i.topics.filter(y => y.id !== x.id), manual: true }) }, '×')));
      return h('div', { class: 'plan-edit' }, h('div', { class: 'tool', style: 'margin:0' }, subj, min, h('span', { class: 'mut' }, 'min'), i.manual ? h('span', { class: 'trk-flag', title: 'You edited this. A new suggestion will not overwrite it.' }, 'edited') : null),
        h('div', { class: 'plan-topics' }, chips.length ? chips : h('span', { class: 'mut' }, topicsOf(i.subject).length ? 'No open topic. Add one with + topic.' : `No ${i.subject} topics in the INTEG Tracker yet. Add them there.`), addable.length ? add : null));
    };
    const patchSaved = (id, patch) => run(async () => { await db.put('settings', { key: 'integPlan', ...ip, items: ip.items.map(x => (x.id === id ? { ...x, ...patch } : x)) }); }, 'integ plan item');
    const patchPreview = (id, patch) => { S.ipreview = { ...S.ipreview, items: S.ipreview.items.map(x => (x.id === id ? { ...x, ...patch } : x)) }; draw(); };
    const noteOf = i => i.subject + ' INTEG study' + ((i.topics || []).length ? ': ' + i.topics.map(x => x.name).join(', ') : '');
    const itemRow = i => {
      const box = h('input', { type: 'checkbox', checked: !!i.done, 'aria-label': 'Done: ' + i.subject });
      box.addEventListener('change', () => patchSaved(i.id, { done: box.checked }));
      return h('div', { class: 'plan-item' }, box, h('b', { style: 'min-width:48px' }, i.date.slice(5)), editor(i, p => patchSaved(i.id, p)),
        h('a', { class: 'btnlink', href: `#/study?track=integ&subj=${encodeURIComponent(i.subject)}&note=${encodeURIComponent(noteOf(i))}` }, 'Start'),
        h('button', { 'aria-label': 'Remove plan item', onclick: () => run(async () => { await db.put('settings', { key: 'integPlan', ...ip, items: ip.items.filter(x => x.id !== i.id) }); }, 'remove integ plan item') }, '×'));
    };
    const pv = S.ipreview;
    return P('INTEG study plan',
      h('section', { class: 'panel recall-queue' }, h('h3', {}, `Recall due today or overdue (${recallQueue.length})`),
        recallQueue.length ? h('div', { class: 'recall-queue-list' }, recallQueue.map(x => h('div', { class: 'recall-queue-item' },
          h('strong', {}, `${x.subject} · ${x.topic.name}`), h('span', { class: x.status === 'overdue' ? 'recall-overdue' : 'recall-due' }, `${x.status === 'overdue' ? 'Overdue' : 'Due today'} · ${x.due}`),
          h('a', { class: 'btnlink', href: `#/integ?tab=tracker&subj=${encodeURIComponent(x.subject)}&recall=${encodeURIComponent(x.topic.id)}` }, 'Start recall'))))
          : h('p', { class: 'mut' }, 'No INTEG recalls are due. You can start one from any topic in the INTEG Tracker.')),
      h('div', { class: 'tool' }, h('button', { class: S.ihorizon === 7 ? 'on' : '', onclick: () => { S.ihorizon = 7; draw(); } }, '7 days'),
        h('button', { class: S.ihorizon === 14 ? 'on' : '', onclick: () => { S.ihorizon = 14; draw(); } }, '2 weeks'),
        h('span', { style: 'flex:1' }),
        h('button', { class: ip.mode === 'order' ? 'on' : '', onclick: () => saveIp({ mode: 'order' }) }, 'My order'),
        h('button', { class: ip.mode === 'weakest' ? 'on' : '', onclick: () => saveIp({ mode: 'weakest' }) }, 'Weakest first')),
      ip.mode === 'weakest'
        ? h('div', { class: 'tool' }, h('span', { class: 'mut' }, 'Ranked by lowest tracker mastery (or logged result if a subject has no topics): '), ...ranked.map((id, i) => h('span', { class: 'chip2' }, `${i + 1}. ${id}${scores[id] == null ? '' : ' · ' + (Math.round(scores[id] * 100) / 100).toFixed(2) + '%'}`)))
        : h('div', { class: 'order-list' }, ...order.map((id, i) => h('div', { class: 'order-item' }, h('b', {}, id), h('span', { class: 'mut' }, scores[id] == null ? 'no result' : (Math.round(scores[id] * 100) / 100).toFixed(2) + '%'),
          h('button', { onclick: () => move(i, -1), disabled: i === 0, title: 'Move up' }, '↑'), h('button', { onclick: () => move(i, 1), disabled: i === order.length - 1, title: 'Move down' }, '↓')))),
      h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: gen }, pv ? 'Suggest again' : `Suggest a plan for the next ${horizon} days`)),
      pv ? h('div', { class: 'panel', style: 'margin-top:8px' }, h('h3', {}, 'Suggested INTEG plan (not saved yet)'),
        pv.days.every(day => !day.kept && !pv.items.some(x => x.date === day.date)) ? h('p', { class: 'mut' }, 'No INTEG room in this window: the saved CPALE plan already uses the free hours. Lower the CPALE plan, or raise the INTEG budget under Settings, then suggest again.') : null,
        ...pv.days.map(day => {
          const it = pv.items.find(x => x.date === day.date);
          return h('div', { class: 'plan-item' }, h('b', { style: 'min-width:48px' }, day.date.slice(5)),
            it ? editor(it, p => patchPreview(it.id, p)) : h('span', { class: 'mut', style: 'flex:1' }, day.kept ? 'Your saved item stays.' : 'No INTEG room today.'),
            h('span', { class: 'mut' }, `free ${(day.freeMin / 60).toFixed(1)} h · CPALE ${(day.used / 60).toFixed(1)} h · room ${(day.room / 60).toFixed(1)} h`),
            it ? h('button', { 'aria-label': 'Drop this day from the plan', onclick: () => { S.ipreview = { ...pv, items: pv.items.filter(x => x.id !== it.id) }; draw(); } }, '×') : null);
        }),
        h('div', { class: 'mut' }, 'Each day lists the topics to study. Change the subject, minutes or topics, or drop a day, before you save.'),
        h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: accept }, 'Accept and save this plan'), h('button', { onclick: () => { S.ipreview = null; draw(); } }, 'Discard'))) : null,
      h('h3', { style: 'margin-top:14px' }, 'Saved INTEG plan'),
      saved.length ? saved.map(itemRow) : h('p', { class: 'mut' }, 'No saved INTEG plan yet. Suggest one, then accept it.'),
      h('div', { class: 'mut', style: 'margin-top:8px' }, 'Classes are fixed busy time inside the term. After the term ends, their hours return to the free pool automatically.'));
  };

  const VIEWS = [['plan', 'Plan'], ['week', 'This week'], ['alloc', 'Time split'], ['settings', 'Settings']];
  const draw = () => {
    const cpalePanel = { plan: planPanel, week: weekPanel, alloc: allocPanel, settings: settingsPanel }[S.view] || planPanel;
    const block = activeBlock(d.blocks, today());
    const scopeTabs = h('div', { class: 'tabs' }, [['cpale', 'CPALE plan'], ['integ', 'INTEG plan']].map(([k, l]) => h('button', { class: S.scope === k ? 'on' : '', onclick: () => { S.scope = k; draw(); } }, l)));
    const cpale = [h('div', { class: 'tabs' }, VIEWS.map(([k, l]) => h('button', { class: S.view === k ? 'on' : '', onclick: () => { S.view = k; draw(); } }, l))), cpalePanel()];
    root.replaceChildren(h('h1', {}, 'Planner'), h('p', { class: 'mut', style: 'margin-top:0' }, `One planner for both tracks. ${block ? `Academic phase: ${block.name}. ` : ''}Phase dates label the term; daily targets come from availability, classes and Auto/Manual split settings. Start work from Study.`),
      scopeTabs, ...(S.scope === 'integ' ? [integPanel()] : cpale));
  };
  try { await load(); draw(); } catch (e) { report(e, 'planner'); }
}

