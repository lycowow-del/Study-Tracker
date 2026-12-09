import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, kidsOf, filesUnder, depthOf, localISO } from './model.js';
import { getSubj, setSubj } from './views.js';
import { classifyLink, copyText } from './links.js';
import { toDesktopFileUri } from './office-links.js';
import { DAY_NAMES, WEEK_ORDER, CONF, CONF_NAMES, STAGES, confOf, coursework, stagesDone, grade, whatIf, normCfg, defaultCfg, validClass, overlap, hoursOf, weeklyHours, classesByDay, minutesOf } from './integ.js';
import { addDays, freeHours, classHoursOn } from './planner.js';
import { normTask, inTerm } from './tasks.js';

const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const fmt = n => (n == null || !Number.isFinite(n) ? '–' : (Math.round(n * 100) / 100).toFixed(2));
const hrs = n => (Math.round(n * 10) / 10) + ' h';

export async function integPage(root) {
  const S = { tab: (location.hash.match(/[?&]tab=(\w+)/) || [])[1] || 'grades', subj: getSubj() };
  let nodes = [], progress = {}, cw = {}, classes = [], rows = [], term = { start: '', end: '' }, plan = null, tasks = [];
  const load = async () => {
    [nodes, classes, rows, tasks] = await Promise.all([db.all('nodes'), db.all('classes'), db.all('integ'), db.all('tasks')]);
    plan = await db.planCfg();
    progress = Object.fromEntries((await db.all('progress')).map(p => [p.id, p]));
    cw = Object.fromEntries((await db.all('coursework')).map(r => [r.id, r]));
    term = (await db.get('settings', 'integTerm')) || { start: '', end: '' };
    if (!term.start && !term.end) term = { start: '', end: '' };
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const cfgFor = subj => normCfg(rows.find(r => r.id === subj));
  const saveCfg = (subj, cfg) => db.put('integ', { ...cfg, id: subj });
  const setRating = async (id, value) => {
    const base = progress[id] || { id, done: false, link: '', comment: '', flags: [] };
    await db.put('progress', { ...base, self: value, updatedAt: new Date().toISOString() });
  };
  const setCw = (id, subj, patch) => {
    const cur = coursework(cw[id], id);
    const next = { ...cur, ...patch, id, subject: subj, updatedAt: new Date().toISOString() };
    return db.put('coursework', next);
  };
  const units = () => {
    const out = [], kids = kidsOf(nodes);
    for (const t of (kids.get('root:' + S.subj) || [])) {
      for (const g of (kids.get(t.id) || [])) {
        if (g.kind !== 'group') continue;
        for (const f of filesUnder(g.id, kids)) out.push({ node: f, topic: t, group: g, depth: depthOf(nodes, f.id) });
      }
    }
    return out;
  };

  // ---- grade calculator ----
  const gradePanel = () => {
    const cfg = cfgFor(S.subj), g = grade(cfg), w = whatIf(cfg);
    const save = next => run(() => saveCfg(S.subj, next), 'integ grade');
    const comp = cfg.components;
    const table = h('table', { class: 'integ-table' },
      h('tr', {}, ['Component', 'Weight %', 'Score %', ''].map(x => h('th', {}, x))),
      ...comp.map((c, i) => {
        const name = h('input', { type: 'text', value: c.name, 'aria-label': 'Component name', placeholder: 'Quizzes' });
        const weight = h('input', { type: 'number', min: 0, max: 100, step: 1, value: c.weight, 'aria-label': 'Weight for ' + c.name });
        const score = h('input', { type: 'number', min: 0, max: 100, step: 0.01, value: c.score == null ? '' : c.score, placeholder: '–', 'aria-label': 'Score for ' + c.name });
        const push = () => {
          const list = cfg.components.map((x, j) => (j === i ? { ...x, name: name.value.trim() || x.name, weight: Math.max(0, Number(weight.value) || 0), score: score.value === '' ? null : Math.min(100, Math.max(0, Number(score.value))) } : x));
          save({ ...cfg, components: list });
        };
        name.addEventListener('change', push); weight.addEventListener('change', push); score.addEventListener('change', push);
        return h('tr', {}, h('td', {}, name), h('td', {}, weight), h('td', {}, score),
          h('td', {}, h('button', { 'aria-label': 'Remove ' + c.name, onclick: () => save({ ...cfg, components: cfg.components.filter((_, j) => j !== i) }) }, '×')));
      }));
    const cutoff = h('input', { type: 'number', min: 0, max: 100, step: 1, value: cfg.cutoff, 'aria-label': 'Passing cut-off' });
    cutoff.addEventListener('change', () => save({ ...cfg, cutoff: Math.min(100, Math.max(0, Number(cutoff.value) || 0)) }));
    const mode = h('select', { 'aria-label': 'Grading mode' }, ['raw', 'transmute'].map(v => h('option', { value: v, selected: cfg.mode === v }, v === 'raw' ? 'Raw percentage' : 'Transmutation formula')));
    mode.addEventListener('change', () => save({ ...cfg, mode: mode.value }));
    const base = h('input', { type: 'number', min: 0, max: 99, step: 1, value: cfg.base, 'aria-label': 'Transmutation base grade' });
    base.addEventListener('change', () => save({ ...cfg, base: Math.min(99, Math.max(0, Number(base.value) || 0)) }));
    const pill = g.final == null ? '–' : g.passed ? 'Passed' : 'Below cut-off';
    return h('section', { class: 'panel' },
      h('div', { class: 'hrow1', style: 'justify-content:space-between;margin:0 0 8px' }, h('h2', {}, 'Integ grade · ' + S.subj), h('span', { class: 'mut' }, 'Editable rules')),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'Set the components and weights your Integ course uses. A blank score is work you have not done yet, and the what-if target uses it.'),
      h('div', { class: 'table-scroll' }, table),
      h('div', { class: 'integ-actions' }, h('button', { onclick: () => save({ ...cfg, components: [...cfg.components, { id: uid(), name: 'New component', weight: 0, score: null }] }) }, '+ Add component')),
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

  // ---- coursework pipeline ----
  const cwPanel = () => {
    const U = units();
    const done = U.reduce((a, u) => a + stagesDone(coursework(cw[u.node.id], u.node.id)), 0), total = U.length * STAGES.length;
    const pct = total ? Math.round(100 * done / total) : 0;
    const head = h('div', { class: 'hrow1', style: 'justify-content:space-between;margin:0 0 6px' },
      h('strong', {}, `${done} of ${total} stages complete`),
      h('span', { class: 'mut' }, `${U.filter(u => stagesDone(coursework(cw[u.node.id])) === STAGES.length).length} of ${U.length} topics drilled`));
    const SHORT = { async: 'Async', lecture: 'Lecture', drill: 'Drill' };
    const tbl = h('table', { class: 'integ-table cw' }, h('tr', {}, h('th', {}, 'Subtopic'), ...STAGES.map(([k, l]) => h('th', { title: l }, SHORT[k])), h('th', { title: 'Confidence' }, 'Conf.')));
    let last = null;
    for (const u of U) {
      if (u.topic.id !== last) {
        last = u.topic.id;
        tbl.append(h('tr', { class: 'tr-topic' }, h('td', { colspan: 5 }, u.topic.name)));
      }
      const rec = coursework(cw[u.node.id], u.node.id);
      const box = ([key]) => {
        const c = h('input', { type: 'checkbox', checked: !!rec.stages[key], 'aria-label': `${STAGES.find(s => s[0] === key)[1]} for ${u.node.name}` });
        c.addEventListener('change', () => run(() => setCw(u.node.id, S.subj, { stages: { ...rec.stages, [key]: c.checked } }), 'coursework stage'));
        return h('label', { class: 'cw-stage' }, c, h('span', {}, ''));
      };
      const confSel = h('select', { class: 'cw-conf ' + (rec.conf ? 'tag-' + rec.conf.toLowerCase() : ''), 'aria-label': 'Confidence for ' + u.node.name },
        [['', 'Not set'], ...CONF_NAMES.map(n => [n, n])].map(([v, l]) => h('option', { value: v, selected: rec.conf === v }, l)));
      confSel.addEventListener('change', () => run(async () => {
        const conf = confSel.value;
        await setCw(u.node.id, S.subj, { conf });
        await setRating(u.node.id, conf ? CONF[conf] : null);
        toast(conf ? `${u.node.name}: ${conf} (${CONF[conf]}/10 shared rating)` : 'Confidence cleared');
      }, 'coursework confidence'));
      const link = h('input', { type: 'text', class: 'link', value: rec.link, placeholder: 'path or link', 'aria-label': 'Notes link for ' + u.node.name });
      link.addEventListener('change', () => run(() => setCw(u.node.id, S.subj, { link: link.value.trim() }), 'coursework link'));
      const lc = classifyLink(rec.link);
      let action = null;
      if (lc.kind === 'desktop') action = h('a', { class: 'btnlink', href: lc.href, title: 'Open in the desktop app' }, 'Open in app');
      else if (lc.kind === 'web') action = h('a', { class: 'btnlink', href: lc.href, target: '_blank', rel: 'noopener noreferrer', title: lc.href }, 'Open');
      else if (lc.kind === 'local') {
        action = h('button', { class: 'warn', title: lc.msg }, 'Copy path');
        action.addEventListener('click', async () => toast((await copyText(rec.link)) ? 'Path copied.' : 'Could not copy the path.', 'ok'));
      }
      tbl.append(h('tr', {}, h('td', { style: `padding-left:${Math.max(0, (u.depth - 1) * 14)}px` }, h('div', {}, u.node.name), h('div', { class: 'cw-link' }, link, action)),
        ...STAGES.map(s => h('td', {}, box(s))), h('td', {}, confSel)));
    }
    if (!U.length) return h('section', { class: 'panel' }, h('p', { class: 'mut' }, 'This subject has no subtopics yet. Add them in Syllabus first.'));
    return h('section', { class: 'panel' }, head, h('div', { class: 'bar', style: 'height:10px' }, h('i', { style: `width:${pct}%` })),
      h('p', { class: 'mut' }, 'Tick each stage as you finish it. The confidence tag is the same 1–10 rating you see in Screening: Weak 3, Fair 6, Mastered 9. A local Office path opens in the desktop app.'),
      h('div', { class: 'table-scroll' }, tbl));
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

  // ---- week: classes first, then the free hours ----
  const weekPanel = () => {
    const today = localISO(), days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
    const f = { subject: S.subj };
    const title = h('input', { type: 'text', placeholder: 'Integ task', 'aria-label': 'Integ task title' });
    const subj = h('select', { 'aria-label': 'Task subject' }, SUBJECTS.map(s => h('option', { value: s, selected: s === f.subject }, s)));
    subj.addEventListener('change', () => { f.subject = subj.value; });
    const due = h('input', { type: 'date', value: today, 'aria-label': 'Task due date' });
    due.addEventListener('change', () => { f.due = due.value; });
    const add = () => {
      const t = title.value.trim();
      if (!t) { toast('Give the task a title.', 'err'); return; }
      run(() => db.put('tasks', normTask({ ...f, title: t, due: due.value, kind: 'integ', id: uid(), createdAt: new Date().toISOString() })), 'add integ task');
    };
    return h('section', { class: 'panel' },
      h('h2', {}, 'Integ week'),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'Classes come first. The rest is free hours for Integ work. Tasks are shared with the Tasks page and the Calendar.'),
      h('div', { class: 'planner-fields' }, title, subj, due, h('button', { onclick: add }, '+ Add Integ task')),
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
      h('header', { class: 'planner-header' }, h('h1', {}, 'Integ'), h('p', {}, 'BSA Integrated Review: grades, coursework pipeline and class schedule. Shared with the CPALE tracker.')),
      h('div', { class: 'tabs' }, [['grades', 'Grade calculator'], ['coursework', 'Coursework'], ['classes', 'Class schedule'], ['week', 'Week']].map(([k, l]) => h('button', { class: S.tab === k ? 'on' : '', onclick: () => { S.tab = k; draw(); } }, l))),
      ['grades', 'coursework'].includes(S.tab) ? h('div', { class: 'tabs' }, SUBJECTS.map(id => h('button', { class: id === S.subj ? 'on' : '', onclick: () => { S.subj = id; setSubj(id); draw(); } }, id))) : null,
      S.tab === 'grades' ? gradePanel() : S.tab === 'coursework' ? cwPanel() : S.tab === 'classes' ? classPanel() : weekPanel()
    ].filter(Boolean));
  };
  try { await load(); draw(); } catch (e) { report(e, 'integ'); }
}
