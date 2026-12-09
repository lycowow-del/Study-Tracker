import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, screenGroups, localISO } from './model.js';
import { buildEvidence, analyze } from './analytics.js';
import { recommend } from './reco.js';
import { generatePlan, planItems, mergePlan, missedItems, weekSummary, addDays, mondayOf, integBudgetFor, freeHours } from './planner.js';
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], hrs = m => (m / 60).toFixed(1) + ' h';
const STAT = { done: 'done', today: 'today', missed: 'missed', upcoming: '', unplanned: 'unplanned', none: '' };

export async function plannerPage(root) {
  const S = { preview: null, removed: false, form: null, view: 'plan', horizon: 7 };
  let d;
  const today = () => localISO();
  const load = async () => {
    d = { nodes: await db.all('nodes'), rounds: await db.all('rounds'), screenings: await db.all('screenings'), assessments: await db.all('assessments'), rows: await db.all('assessmentRows'), prog: await db.all('progress'),
      types: await db.assessTypes(), cS: await db.screenCfg(), cA: await db.analyticsCfg(), cfg: await db.planCfg(), sessions: await db.all('sessions'), plan: await db.all('plan'),
      classes: await db.all('classes'), term: (await db.get('settings', 'integTerm')) || { start: '', end: '' } };
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const P = (title, ...k) => h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, title), ...k);

  const subjectData = () => {
    const skip = new Set(d.types.filter(t => !t.countsTowardMastery).map(t => t.id)), ev = buildEvidence({ ...d, skipTypes: skip }), now = new Date(), isDone = id => d.prog.some(p => p.id === id && p.done);
    const subjects = [], due = [];
    for (const s of SUBJECTS) {
      const groups = screenGroups(d.nodes, s); if (!groups.length) continue;
      const res = analyze({ groups, items: ev.items, excluded: ev.excluded, cA: d.cA, cS: d.cS, now });
      subjects.push({ id: s, topics: res.per.map(p => ({ gid: p.g.group.id, name: p.g.group.name, size: p.g.size, ticked: p.g.files.filter(f => isDone(f.id)).length, S: p.S, tos: p.g.group.tos })) });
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
    return P('Plan settings',
      h('div', { class: 'field', style: 'margin-bottom:6px' }, h('span', {}, 'Hours available on each day')),
      h('table', { class: 'daygrid' },
        h('tr', {}, ...[h('th', {}, ''), ...order.map(g => h('th', {}, DOW[g]))]),
        h('tr', {}, h('td', {}, 'Hours'), ...order.map(g => h('td', {}, num(cfg.hours[g], 0, 16, false, v => { const hh = [...cfg.hours]; hh[g] = v; save({ hours: hh }); }, DOW[g] + ' hours', 'h'))))),
      h('div', { class: 'fieldgrid', style: 'margin-top:16px' },
        h('label', { class: 'field' }, h('span', {}, 'Days per subject block'), num(cfg.blockDays, 1, 14, true, v => save({ blockDays: v }), 'Block days', 'days')),
        h('label', { class: 'field' }, h('span', {}, 'Spaced-review minutes a day'), num(cfg.reviewMinutes, 0, 240, true, v => save({ reviewMinutes: v }), 'Review minutes', 'min')),
        h('label', { class: 'field' }, h('span', {}, 'Focus subtopics a day'), num(cfg.focus, 1, 8, true, v => save({ focus: v }), 'Focus subtopics'))),
      h('div', { class: 'mut', style: 'margin-top:12px' }, 'Defaults are placeholders: weekdays 3 h, Saturday 4 h, Sunday 2 h. Set your real availability, and 0 for days off.'),
      h('div', { class: 'mut', style: 'margin-top:6px' }, 'Classes from Integ reduce these hours. The plan uses only the free hours after classes, inside the class term.'),
      h('div', { class: 'fieldgrid', style: 'margin-top:16px' },
        h('label', { class: 'field' }, h('span', {}, 'CPALE daily floor (h)'), num(cfg.cpaleFloor ?? 1.5, 0, 16, false, v => save({ cpaleFloor: v }), 'CPALE floor', 'h')),
        h('label', { class: 'field' }, h('span', {}, 'INTEG daily budget (h)'), num(cfg.integBudget ?? 2, 0, 16, false, v => save({ integBudget: v }), 'INTEG budget', 'h'))),
      h('div', { class: 'mut', style: 'margin-top:6px' }, 'INTEG is filled first; CPALE keeps at least the floor. Leftover hours go to CPALE.'),
      h('div', { class: 'field', style: 'margin-top:12px' }, h('span', {}, `This week's INTEG override (from ${mondayOf(today())})`),
        num(integBudgetFor(cfg, today()), 0, 16, false, v => save({ integOverrides: { ...(cfg.integOverrides || {}), [mondayOf(today())]: v } }), 'INTEG override', 'h'),
        h('button', { onclick: () => run(async () => { const next = { ...(cfg.integOverrides || {}) }; delete next[mondayOf(today())]; await db.put('settings', { key: 'plan', ...cfg, integOverrides: next }); }, 'clear override') }, 'Clear override')),
      h('div', { class: 'mut', style: 'margin-top:6px' }, 'Use an override for a heavy or light week. Clear it to go back to the daily budget.'));
  };

  const horizonToggle = () => h('div', { class: 'tool' },
    h('button', { class: S.horizon === 7 ? 'on' : '', onclick: () => { S.horizon = 7; draw(); } }, '7 days'),
    h('button', { class: S.horizon === 14 ? 'on' : '', onclick: () => { S.horizon = 14; draw(); } }, '2 weeks'));
  const weekPanel = () => {
    const ws = weekSummary({ today: today(), cfg: d.cfg, sessions: d.sessions, plan: d.plan, classes: d.classes, term: d.term, horizon: S.horizon });
    return P(`Next ${S.horizon} days (from ${ws.monday})`, horizonToggle(),
      h('div', {}, `Logged ${hrs(ws.actual)} of ${hrs(ws.target)} free hours · classes ${hrs(ws.classes)} · planned ${hrs(ws.planned)}`),
      h('table', {}, h('tr', {}, ['Day', 'Class', 'Free', 'Planned', 'Done (ticked)', 'Logged', 'Status'].map(x => h('th', {}, x))),
        ws.rows.map(r => h('tr', {}, h('td', {}, `${DOW[new Date(r.date + 'T00:00:00Z').getUTCDay()]} ${r.date.slice(5)}`), h('td', {}, r.classMin ? hrs(r.classMin) : '–'), h('td', {}, hrs(r.avail)), h('td', {}, r.planned ? hrs(r.planned) : '–'), h('td', {}, r.planned ? hrs(r.doneMin) : '–'), h('td', {}, r.actual ? hrs(r.actual) : '–'),
          h('td', { style: r.status === 'missed' ? 'color:var(--err)' : r.status === 'done' ? 'color:var(--ac)' : '' }, STAT[r.status])))),
      h('div', { class: 'mut' }, 'Free = your available hours minus classes. Logged = study-log sessions that day. Done = plan items you ticked. Past days with unfinished items show as missed.'));
  };

  const planPanel = () => {
    const t = today(), upcoming = d.plan.filter(p => p.date >= t).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)), missed = missedItems(d.plan, t).sort((a, b) => a.date.localeCompare(b.date));
    const over = [];
    for (let i = 0; i < S.horizon; i++) { const date = addDays(t, i); const free = freeHours(d.cfg, date, d.classes, d.term); const integ = integBudgetFor(d.cfg, date); const floor = d.cfg.cpaleFloor ?? 1.5; if (integ + floor > free + 1e-9) over.push({ date, free }); }
    const suggest = () => { const { subjects, due } = subjectData(); S.preview = generatePlan({ start: t, horizon: S.horizon, cfg: d.cfg, subjects, due, cS: d.cS, classes: d.classes, term: d.term }); draw(); };
    const accept = () => { const { remove, add } = mergePlan(d.plan, planItems(S.preview.days, new Date().toISOString()), t); run(async () => { for (const p of remove) await db.del('plan', p.id); await db.putMany('plan', add); S.preview = null; toast('Plan saved'); }, 'save plan'); };
    const item = p => { const c = h('input', { type: 'checkbox', 'aria-label': 'Done' }); c.checked = p.done; c.addEventListener('change', () => run(() => db.put('plan', { ...p, done: c.checked }), 'plan item'));
      return h('div', { class: 'frow', style: 'align-items:center' }, c, h('span', {}, `${p.date.slice(5)} · ${p.subject} · ${p.name} · ${p.minutes} min · ${p.label}`), h('a', { class:'btnlink', href:`#/study?subj=${encodeURIComponent(p.subject)}&gid=${encodeURIComponent(p.gid || '')}` }, 'Start study'), h('button', { onclick: () => run(() => db.del('plan', p.id), 'remove plan item') }, '✕')); };
    const pv = S.preview;
    return P('Plan', horizonToggle(),
      over.length ? h('div', { class: 'overbudget', style: 'border:1px solid var(--err);padding:8px;margin-bottom:8px' }, h('strong', {}, 'Over budget this week'), h('p', { class: 'mut' }, `Classes + INTEG budget + CPALE floor exceed free hours on ${over.length} day(s).`), h('button', { onclick: () => { const mon = mondayOf(t); const minFree = Math.min(...over.map(x => x.free)); const next = Math.max(0, minFree - (d.cfg.cpaleFloor ?? 1.5)); run(async () => { await db.put('settings', { key: 'plan', ...d.cfg, integOverrides: { ...(d.cfg.integOverrides || {}), [mon]: next } }); }, 'trim integ'); } }, 'Trim INTEG to fit')) : null,
      h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: suggest }, upcoming.length ? 'Re-plan from today' : `Suggest a plan for the next ${S.horizon} days`), h('span', { class: 'mut' }, 'Saving replaces only future unfinished items. Past and ticked items are kept.')),
      pv ? h('div', { class: 'panel', style: 'margin-bottom:8px' }, h('h2', {}, 'Suggested plan (not saved yet)'),
        pv.days.length ? [...pv.days.map(day => h('div', { style: 'margin:6px 0' }, h('b', {}, `${DOW[new Date(day.date + 'T00:00:00Z').getUTCDay()]} ${day.date.slice(5)} · ${hrs(day.hours * 60)} free${day.classMin ? ` (${hrs(day.classMin)} class)` : ''}${day.subject ? ' · ' + day.subject : ''}`),
          ...day.items.map(i => h('div', {}, `${i.minutes} min · ${i.name} (${i.label})`)), ...day.reviews.map(r => h('div', { class: 'mut' }, `${r.minutes} min · ${r.name} (spaced review)`)),
          !day.items.length && !day.reviews.length ? h('div', { class: 'mut' }, 'Nothing to study: every subtopic is at or above Strong.') : null)),
          h('div', { class: 'mut' }, `Subject time split by need: ${pv.shares.map(s => `${s.subject} ${(100 * s.share).toFixed(0)}%`).join(' · ') || 'none'}. Subtopics are ranked by (Strong cut-off minus score) x notes files, with less priority for time already planned. Unscreened subtopics count as if at the Weak cut-off. This is a suggestion, not a prediction.`),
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
    const gp = generatePlan({ start: t, cfg: d.cfg, subjects, due: [], cS: d.cS, classes: d.classes, term: d.term, horizon: S.horizon });
    return P('Time allocation by subject', h('table', {}, h('tr', {}, ['Subject', 'Share of need', 'Planned (next 7 days)', 'Logged (last 7 days)'].map(x => h('th', {}, x))),
      SUBJECTS.map(s => { const sh = gp.shares.find(x => x.subject === s); return h('tr', {}, h('td', {}, s), h('td', {}, sh ? (100 * sh.share).toFixed(0) + '%' : '–'), h('td', {}, plannedBy[s] ? hrs(plannedBy[s]) : '–'), h('td', {}, by[s] ? hrs(by[s]) : '–')); })),
      h('div', { class: 'mut' }, 'Share of need = each subject\'s total (Strong cut-off minus score) x notes files, as a percent of all subjects with something left to improve. Subjects with no syllabus yet show a dash.'));
  };

  const VIEWS = [['plan', 'Plan'], ['week', 'This week'], ['alloc', 'Time split'], ['settings', 'Settings']];
  const draw = () => {
    const panel = { plan: planPanel, week: weekPanel, alloc: allocPanel, settings: settingsPanel }[S.view] || planPanel;
    root.replaceChildren(h('h1', {}, 'Planner'), h('p', { class: 'mut', style: 'margin-top:0' }, 'Build your schedule here, then start the work from Study.'),
      h('div', { class: 'tabs' }, VIEWS.map(([k, l]) => h('button', { class: S.view === k ? 'on' : '', onclick: () => { S.view = k; draw(); } }, l))),
      panel());
  };
  try { await load(); draw(); } catch (e) { report(e, 'planner'); }
}
