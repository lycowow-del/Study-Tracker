import { h, report, toast } from './ui.js';
import * as db from './db.js';
import { localISO, overall, SUBJECTS, nodeTrack } from './model.js';
import { pullDueBeforeAssessment, dueStatus, dueByTopic } from './recall.js';
import { addDays } from './planner.js';
import { activeBlock, daysTo } from './sprint2.js';
import { normTask, classEntries, KIND_NAMES, isOverdue, KINDS } from './tasks.js';
import { trackOf } from './track.js';
import { buildIcs } from './ics.js';
import { isDate } from './sprint2.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const mins = value => value ? value >= 60 ? `${Math.floor(value / 60)}h ${value % 60 ? value % 60 + 'm' : ''}` : `${value}m` : '—';
const dateLabel = iso => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const longDate = iso => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const FILTERS = [['all', 'All'], ['cpale', 'CPALE'], ['integ', 'INTEG'], ['classes', 'Classes'], ['assess', 'Assessments'], ['personal', 'Personal']];
const shiftMonth = (month, delta) => { const x = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };

export async function calendarPage(root) {
  let d, filter = 'all', view = 'month', month = localISO().slice(0, 7), day = localISO();
  let taskForm = { title: '', kind: 'cpale', subject: '', due: localISO(), minutes: '' };
  let eventForm = { title: '', date: localISO(), time: '', notes: '' };
  const load = async () => {
    const examRec = (await db.get('settings', 'exam')) || {};
    d = {
      blocks: await db.blocksCfg(), sessions: await db.all('sessions'), plan: await db.all('plan'),
      tasks: (await db.all('tasks')).map(t => normTask(t)), classes: await db.all('classes'),
      term: (await db.get('settings', 'integTerm')) || { start: '', end: '' },
      exam: isDate(String(examRec.date || '')) ? examRec.date : '',
      assess: (await db.all('assessments')).filter(a => !a.removedAt), aRows: await db.all('assessmentRows'), types: await db.assessTypes(),
      ipRec: (await db.get('settings', 'integPlan')) || {}, nodes: await db.all('nodes'), recalls: await db.all('recalls'), prog: await db.all('progress'),
      integPlan: [],
      events: (((await db.get('settings', 'personalEvents')) || {}).items || []).filter(e => e && isDate(String(e.date || '')))
    };
    d.integPlan = Array.isArray(d.ipRec.items) ? d.ipRec.items : [];
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const show = entry => filter === 'all' ? true
    : filter === 'classes' ? entry.type === 'class'
      : filter === 'assess' ? entry.type === 'assess'
        : entry.kind === filter;
  const entryTitle = entry => {
    if (entry.type === 'class') return `${entry.subject} class`;
    if (entry.type === 'assess') return `${entry.subject} · ${entry.title}`;
    if (entry.type === 'task') return entry.title;
    if (entry.type === 'iplan') return entry.block === 'review' ? `INTEG reviews${entry.recalls.length ? ': ' + entry.recalls.length + ' due' : ''}` : `${entry.subject} · INTEG study${entry.topics.length ? ': ' + entry.topics.map(t => t.name).join(', ') : ''}`;
    if (entry.type === 'recall') return `${entry.subject} · Recall: ${entry.title}`;
    if (entry.type === 'event') return entry.title;
    return entry.title;
  };

  const draw = () => {
    const today = localISO(), current = activeBlock(d.blocks, today);
    const rangeFrom = view === 'month' ? addDays(month + '-01', -((new Date(month + '-01T00:00:00').getDay() + 6) % 7)) : today;
    const rangeTo = view === 'month' ? addDays(rangeFrom, 41) : addDays(today, 13);
    const aBy = new Map();
    for (const r of d.aRows) (aBy.get(r.assessmentId) || aBy.set(r.assessmentId, []).get(r.assessmentId)).push(r);
    const aScore = a => overall(aBy.get(a.id) || []).score;
    const tName = id => (d.types.find(t => t.id === id) || { name: 'Assessment' }).name;
    // INTEG reviews: each live INTEG topic has one due date (its latest review's next date, or the first review a plan tick scheduled).
    const recallEntries = [...dueByTopic(d.recalls, Object.fromEntries((d.prog || []).map(p => [p.id, p]))).values()].map(x => {
      const topic = d.nodes.find(n => n.id === x.topicId && n.kind === 'file' && nodeTrack(n) === 'integ' && !n.removedAt);
      if (!topic) return null;
      const events = d.assess.filter(a => trackOf(a) === 'integ' && a.subject === topic.subject && a.date && d.aRows.some(r => r.assessmentId === a.id && r.groupId === topic.id)).map(a => ({ topicId: topic.id, date: a.date }));
      const due = pullDueBeforeAssessment(x.due, events, topic.id, today, x.completedAt || today);
      return { type: 'recall', kind: 'integ', date: due, title: topic.name, subject: topic.subject, topicId: topic.id, state: dueStatus(due, today), id: 'recall:' + topic.id };
    }).filter(Boolean);
    const entries = [
      ...d.integPlan.filter(i => !i.removedAt && i.date).map(i => ({ type: 'iplan', kind: 'integ', date: i.date, subject: i.subject, minutes: i.minutes, done: !!i.done, topics: Array.isArray(i.topics) ? i.topics : [], block: i.block || 'study', recalls: Array.isArray(i.recalls) ? i.recalls : [], start: i.start || '', end: i.end || '', title: i.block === 'review' ? 'INTEG reviews' : 'INTEG study', id: i.id })),
      ...recallEntries,
      ...d.plan.filter(i => !i.removedAt).map(i => ({ type: 'plan', kind: 'cpale', date: i.date, title: i.name, subject: i.subject, minutes: i.minutes, done: i.done, id: i.id, gid: i.gid || '' })),
      ...d.tasks.filter(t => !t.removedAt && t.due).map(t => ({ type: 'task', kind: t.kind, date: t.due, title: t.title, subject: t.subject, minutes: t.minutes, done: t.done, id: t.id, task: t })),
      ...d.events.map(e => ({ type: 'event', kind: 'personal', date: e.date, title: e.title, time: e.time || '', notes: e.notes || '', id: e.id })),
      ...d.assess.filter(a => a.date).map(a => ({ type: 'assess', kind: trackOf(a), date: a.date, title: a.name, subject: a.subject, score: aScore(a), typeName: tName(a.typeId), scheduled: !!a.scheduled, id: a.id, assessment: a })),
      ...classEntries(d.classes, rangeFrom, rangeTo, d.term)
    ];
    if (d.exam && d.exam >= rangeFrom && d.exam <= rangeTo) entries.push({ type: 'exam', kind: 'cpale', date: d.exam, title: 'CPALE exam', subject: '' });
    if (d.term.start && d.term.start >= rangeFrom && d.term.start <= rangeTo) entries.push({ type: 'term', kind: 'system', date: d.term.start, title: 'Term starts' });
    if (d.term.end && d.term.end >= rangeFrom && d.term.end <= rangeTo) entries.push({ type: 'term', kind: 'system', date: d.term.end, title: 'Term ends' });
    const byDate = new Map();
    for (const entry of entries) if (entry.date && entry.date >= rangeFrom && entry.date <= rangeTo) (byDate.get(entry.date) || byDate.set(entry.date, []).get(entry.date)).push(entry);
    const itemsOn = date => (byDate.get(date) || []).filter(show);

    const addTask = () => {
      const title = taskForm.title.trim();
      if (!title) { toast('Give the task a title.', 'err'); return; }
      if (taskForm.due && !isDate(taskForm.due)) { toast('Enter a real task due date.', 'err'); return; }
      const t = normTask({ ...taskForm, title, id: uid('t'), createdAt: new Date().toISOString() });
      run(async () => { await db.put('tasks', t); taskForm = { ...taskForm, title: '', minutes: '' }; toast('Task added'); }, 'add calendar task');
    };
    const addEvent = () => {
      const title = eventForm.title.trim();
      if (!title) { toast('Give the event a title.', 'err'); return; }
      if (!isDate(eventForm.date)) { toast('Enter a real event date.', 'err'); return; }
      const e = { id: uid('e'), title, date: eventForm.date, time: eventForm.time, notes: eventForm.notes.trim(), createdAt: new Date().toISOString() };
      run(async () => { await db.put('settings', { key: 'personalEvents', items: [...d.events, e] }); eventForm = { ...eventForm, title: '', notes: '' }; toast('Personal event added'); }, 'add personal event');
    };

    const taskTitle = h('input', { type: 'text', placeholder: 'Task title', value: taskForm.title, 'aria-label': 'Calendar task title' });
    taskTitle.addEventListener('input', () => { taskForm.title = taskTitle.value; });
    const taskKind = h('select', { 'aria-label': 'Calendar task type' }, KINDS.map(k => h('option', { value: k, selected: k === taskForm.kind }, KIND_NAMES[k])));
    taskKind.addEventListener('change', () => { taskForm.kind = taskKind.value; });
    const taskSubj = h('select', { 'aria-label': 'Calendar task subject' }, [['', 'No subject'], ...SUBJECTS.map(s => [s, s])].map(([v, l]) => h('option', { value: v, selected: v === taskForm.subject }, l)));
    taskSubj.addEventListener('change', () => { taskForm.subject = taskSubj.value; });
    const taskDue = h('input', { type: 'date', value: taskForm.due, 'aria-label': 'Calendar task due date' });
    taskDue.addEventListener('change', () => { taskForm.due = taskDue.value; });
    const taskMin = h('input', { type: 'number', min: 0, max: 600, step: 5, placeholder: 'min', value: taskForm.minutes, 'aria-label': 'Calendar task minutes' });
    taskMin.addEventListener('input', () => { taskForm.minutes = taskMin.value; });
    taskTitle.addEventListener('keydown', e => { if (e.key === 'Enter') addTask(); });

    const evTitle = h('input', { type: 'text', placeholder: 'Personal event', value: eventForm.title, 'aria-label': 'Personal event title' });
    evTitle.addEventListener('input', () => { eventForm.title = evTitle.value; });
    const evDate = h('input', { type: 'date', value: eventForm.date, 'aria-label': 'Personal event date' });
    evDate.addEventListener('change', () => { eventForm.date = evDate.value; });
    const evTime = h('input', { type: 'time', value: eventForm.time, 'aria-label': 'Personal event time' });
    evTime.addEventListener('change', () => { eventForm.time = evTime.value; });
    const evNotes = h('input', { type: 'text', placeholder: 'Notes (optional)', value: eventForm.notes, 'aria-label': 'Personal event notes' });
    evNotes.addEventListener('input', () => { eventForm.notes = evNotes.value; });
    evTitle.addEventListener('keydown', e => { if (e.key === 'Enter') addEvent(); });

    const addPanel = h('section', { class: 'panel calendar-add' },
      h('h2', {}, 'Add to the calendar'),
      h('div', { class: 'task-form' }, taskTitle, taskKind, taskSubj, taskDue, taskMin, h('button', { class: 'btn-primary', onclick: addTask }, '+ Add task')),
      h('div', { class: 'task-form', style: 'margin-top:8px' }, evTitle, evDate, evTime, evNotes, h('button', { onclick: addEvent }, '+ Add personal event')));

    const taskRow = entry => {
      const box = h('input', { type: 'checkbox', checked: entry.done, 'aria-label': 'Done: ' + entry.title });
      box.addEventListener('change', () => run(() => db.put('tasks', { ...entry.task, done: box.checked }), 'calendar task done'));
      return h('div', { class: 'cal-item cal-task' }, box, h('b', {}, entry.title),
        h('small', {}, `${KIND_NAMES[entry.kind] || 'Task'}${entry.subject ? ' · ' + entry.subject : ''}${entry.minutes ? ' · ' + mins(entry.minutes) : ''}${entry.done ? ' · done' : ''}`),
        h('a', { class: 'btnlink', href: `#/study?track=${entry.kind === 'integ' ? 'integ' : 'cpale'}&subj=${encodeURIComponent(entry.subject || '')}&note=${encodeURIComponent(entry.title)}` }, '▶ Focus'));
    };
    const planRow = entry => {
      const box = h('input', { type: 'checkbox', checked: entry.done, 'aria-label': 'Done: ' + entry.title });
      box.addEventListener('change', () => run(async () => { const p = d.plan.find(x => x.id === entry.id); if (p) await db.put('plan', { ...p, done: box.checked }); }, 'calendar plan done'));
      return h('div', { class: 'cal-item' }, box, h('b', {}, `${entry.subject} · ${entry.title}`), h('small', {}, `${entry.minutes}m`),
        h('a', { class: 'btnlink', href: `#/study?track=cpale&subj=${encodeURIComponent(entry.subject || '')}&gid=${encodeURIComponent(entry.gid || '')}&note=${encodeURIComponent(entry.title)}` }, '▶ Focus'));
    };
    const iplanRow = entry => {
      const box = h('input', { type: 'checkbox', checked: entry.done, 'aria-label': 'Done: ' + entryTitle(entry) });
      box.addEventListener('change', () => run(() => db.put('settings', { ...d.ipRec, key: 'integPlan', items: d.integPlan.map(x => x.id === entry.id ? { ...x, done: box.checked } : x) }), 'calendar INTEG plan done'));
      const note = `${entry.subject} INTEG study${entry.topics.length ? ': ' + entry.topics.map(t => t.name).join(', ') : ''}`;
      return h('div', { class: 'cal-item cal-iplan' }, box,
        h('div', { style: 'display:grid;gap:2px' }, h('b', {}, entry.block === 'review' ? 'INTEG reviews' : `${entry.subject} · INTEG study`),
          entry.block === 'review' ? h('small', {}, entry.recalls.map(r => r.name).join(' · ') || 'No reviews were due.') : entry.topics.length ? h('small', {}, entry.topics.map(t => t.name).join(' · ')) : h('small', {}, 'No topics picked yet. Open the Planner to choose them.')),
        h('small', {}, `${entry.start ? entry.start + ' to ' + entry.end + ' · ' : ''}${mins(entry.minutes)}${entry.done ? ' · done' : ''}`),
        h('a', { class: 'btnlink', href: `#/study?track=integ&subj=${encodeURIComponent(entry.subject || '')}&note=${encodeURIComponent(note)}` }, '▶ Focus'));
    };
    const recallRow = entry => h('div', { class: 'cal-item cal-recall' }, h('b', {}, `${entry.subject} · ${entry.title}`),
      h('small', {}, entry.state === 'overdue' ? `Recall · overdue since ${dateLabel(entry.date)}` : entry.state === 'due' ? 'Recall · due today' : 'Recall due'),
      h('a', { class: 'btnlink', href: `#/integ?tab=tracker&subj=${encodeURIComponent(entry.subject)}&recall=${encodeURIComponent(entry.topicId)}` }, 'Start recall'));
    const eventRow = entry => {
      const remove = () => run(async () => { await db.put('settings', { key: 'personalEvents', items: d.events.filter(x => x.id !== entry.id) }); }, 'remove personal event');
      return h('div', { class: 'cal-item cal-event' }, h('b', {}, entry.title),
        h('small', {}, `${entry.time || 'All day'}${entry.notes ? ' · ' + entry.notes : ''}`),
        h('button', { 'aria-label': 'Remove event', onclick: () => { if (confirm(`Remove "${entry.title}"?`)) remove(); } }, '×'));
    };
    const dayItem = entry => {
      if (entry.type === 'class') return h('div', { class: 'cal-item cal-class' }, h('b', {}, `${entry.subject} · ${entry.start}–${entry.end}`), h('small', {}, entry.room || 'Class'));
      if (entry.type === 'exam') return h('div', { class: 'cal-item cal-exam' }, h('b', {}, 'CPALE exam'), h('small', {}, dateLabel(entry.date)));
      if (entry.type === 'term') return h('div', { class: 'cal-item' }, h('b', {}, entry.title), h('small', {}, dateLabel(entry.date)));
      if (entry.type === 'assess') return h('div', { class: 'cal-item cal-assess' }, h('b', {}, `${entry.subject} · ${entry.title}`),
        h('small', {}, entry.score == null ? (entry.scheduled ? 'Scheduled' : 'No score') : `${entry.score.toFixed(1)}% · ${entry.typeName}`),
        h('a', { class: 'btnlink', href: `#/assessments?subj=${encodeURIComponent(entry.subject || '')}` }, 'Open'));
      if (entry.type === 'task') return taskRow(entry);
      if (entry.type === 'iplan') return iplanRow(entry);
      if (entry.type === 'recall') return recallRow(entry);
      if (entry.type === 'event') return eventRow(entry);
      return planRow(entry);
    };

    let body;
    if (view === 'month') {
      const cells = [];
      for (let i = 0; i < 42; i++) {
        const date = addDays(rangeFrom, i), list = itemsOn(date);
        cells.push(h('button', { type: 'button', class: 'integ-cell' + (date.slice(0, 7) !== month ? ' out' : '') + (date === today ? ' today' : '') + (date === day ? ' sel' : ''),
          onclick: () => { day = date; if (date.slice(0, 7) !== month) month = date.slice(0, 7); draw(); }, title: list.map(entryTitle).join(' · ') || date },
          h('span', { class: 'd' }, String(Number(date.slice(8, 10)))), list.length ? h('span', { class: 'n' }, String(list.length)) : null,
          h('span', { class: 'dots' }, ...list.slice(0, 4).map(e => h('i', { class: 'dot ' + e.type })))));
      }
      const list = itemsOn(day);
      body = [
        h('div', { class: 'integ-month' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => h('div', { class: 'integ-dow' }, x)), ...cells),
        h('div', { class: 'integ-cal-daylist' }, h('h3', {}, longDate(day)),
          list.length ? list.map(dayItem) : h('p', { class: 'mut' }, 'Nothing on this day. Use the forms above to add a task or an event.'))
      ];
    } else {
      const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
      body = [h('div', { class: 'calendar-days' }, ...days.map(date => {
        const list = itemsOn(date);
        return h('article', { class: 'calendar-day' + (date === today ? ' calendar-day-current' : '') },
          h('div', { class: 'calendar-day-head' }, h('strong', {}, dateLabel(date)), h('span', {}, `${list.length} item${list.length === 1 ? '' : 's'}`)),
          h('div', { class: 'calendar-day-items' }, ...list.slice(0, 6).map(e => h('div', {}, h('span', {}, entryTitle(e)), h('small', {}, (e.type === 'task' || e.type === 'iplan') && e.done ? 'done' : e.type === 'event' ? 'personal' : e.type === 'iplan' ? 'INTEG plan' : e.type))),
            list.length > 6 ? h('small', { class: 'mut' }, `+${list.length - 6} more`) : null,
            !list.length ? h('small', { class: 'mut' }, 'Nothing planned') : null));
      }))];
    }

    const overdue = d.tasks.filter(t => !t.removedAt && isOverdue(t, today));
    const missed = d.plan.filter(item => !item.removedAt && item.date < today && !item.done);
    const missedInteg = d.integPlan.filter(i => !i.removedAt && i.date && i.date < today && !i.done);
    const lateRecalls = recallEntries.filter(r => r.state === 'overdue').sort((a, b) => a.date.localeCompare(b.date));
    const recovery = h('section', { class: 'panel calendar-recovery' },
      h('div', { class: 'calendar-section-head' }, h('div', {}, h('h2', {}, 'Needs attention'), h('p', { class: 'mut' }, 'Overdue tasks and unfinished study work.')),
        h('span', { class: 'calendar-count' }, String(overdue.length + missed.length + missedInteg.length + lateRecalls.length))),
      overdue.length || missed.length || missedInteg.length || lateRecalls.length ? h('div', { class: 'calendar-recovery-list' },
        ...overdue.slice(0, 6).map(t => h('div', {}, h('div', {}, h('strong', {}, t.title), h('span', {}, `${KIND_NAMES[t.kind]} · due ${dateLabel(t.due)}`)), h('a', { class: 'btnlink', href: '#/tasks' }, 'Open tasks'))),
        ...missed.slice(0, 6).map(p => h('div', {}, h('div', {}, h('strong', {}, p.name), h('span', {}, `${dateLabel(p.date)} · ${p.subject} · ${p.minutes}m`)), h('a', { class: 'btnlink', href: '#/planner' }, 'Open planner'))),
        ...missedInteg.slice(0, 6).map(p => h('div', {}, h('div', {}, h('strong', {}, `${p.subject} · INTEG study`), h('span', {}, `${dateLabel(p.date)} · ${(p.topics || []).map(t => t.name).join(', ') || p.minutes + 'm'}`)), h('a', { class: 'btnlink', href: '#/planner' }, 'Open planner'))),
        ...lateRecalls.slice(0, 6).map(r => h('div', {}, h('div', {}, h('strong', {}, `${r.subject} · Recall: ${r.title}`), h('span', {}, `due ${dateLabel(r.date)}`)), h('a', { class: 'btnlink', href: `#/integ?tab=tracker&subj=${encodeURIComponent(r.subject)}&recall=${encodeURIComponent(r.topicId)}` }, 'Start recall'))))
        : h('p', { class: 'calendar-clear' }, 'You are all caught up.'));

    const examDays = d.exam ? daysTo(d.exam, today) : null;
    const blockStatus = current?.state === 'current' ? 'Current study phase' : current?.state === 'upcoming' ? 'Next study phase' : current ? 'Most recent study phase' : 'Study phases';
    const blockDates = current ? [current.from ? dateLabel(current.from) : 'Start date open', current.to ? dateLabel(current.to) : 'End date open'].join(' – ') : 'Set phase dates in Settings to show the current phase here.';
    const blockTiming = current?.state === 'current' && current.to ? (daysTo(current.to, today) === 0 ? 'Ends today' : `${daysTo(current.to, today)} day(s) left`) : current?.state === 'upcoming' && current.from ? `Starts in ${daysTo(current.from, today)} day(s)` : '';
    const exportIcs = () => {
      const text = buildIcs({ tasks: d.tasks, assessments: d.assess, aRows: d.aRows, classes: d.classes, term: d.term, exam: d.exam, plan: d.plan, integPlan: d.integPlan, recalls: recallEntries, events: d.events, from: today, to: addDays(today, 120) });
      const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: 'tickmark.ics' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('Calendar file downloaded. Import it into Google Calendar.');
    };

    const nav = view === 'month'
      ? [h('button', { onclick: () => { month = shiftMonth(month, -1); day = month + '-01'; draw(); } }, '←'),
        h('strong', { style: 'min-width:78px;text-align:center' }, month),
        h('button', { onclick: () => { month = shiftMonth(month, 1); day = month + '-01'; draw(); } }, '→'),
        h('button', { onclick: () => { month = today.slice(0, 7); day = today; draw(); } }, 'Today')]
      : [h('strong', {}, `Next 14 days from ${dateLabel(today)}`)];

    root.replaceChildren(
      h('header', { class: 'calendar-hero' },
        h('div', {}, h('span', {}, 'ONE CALENDAR'), h('h1', {}, 'Calendar'),
          h('p', {}, `CPALE, INTEG, classes and personal events in one place.${current ? ` ${current.name} is the active block.` : ''}`)),
        h('div', { class: 'calendar-countdown' }, h('strong', {}, d.exam ? examDays < 0 ? 'Passed' : String(examDays) : '—'), h('span', {}, d.exam ? 'days to CPALE' : 'exam date not set'),
          h('a', { href: '#/settings' }, d.exam ? dateLabel(d.exam) : 'Set in Settings'))),
      addPanel,
      h('section', { class: 'panel calendar-block' },
        h('div', { class: 'calendar-section-head' }, h('div', {}, h('h2', {}, blockStatus), h('p', { class: 'mut' }, current ? current.name : 'No phase dates are active.')),
          current ? h('span', { class: 'calendar-count' }, blockTiming || 'Dates open') : null),
        h('div', { class: 'calendar-block-dates' }, blockDates),
        h('p', { class: 'mut' }, 'These phases label your academic season on the calendar. Planner hours still come from your availability, class schedule, CPALE minimum and INTEG split; changing a phase date does not silently change those budgets.'),
        h('div', { class: 'tool' }, h('a', { class: 'btnlink', href: '#/planner' }, 'Open Planner'), h('a', { class: 'btnlink', href: '#/settings' }, 'Edit study phase dates'))),
      h('section', { class: 'panel calendar-schedule' },
        h('div', { class: 'calendar-section-head' }, h('div', {}, h('h2', {}, 'Schedule'), h('p', { class: 'mut' }, 'One master calendar. All shows both tracks; CPALE only and INTEG only filter by track. Classes, assessments and personal items have their own filters.')),
          h('a', { class: 'btnlink', href: '#/planner' }, 'Open planner')),
        h('div', { class: 'tool calendar-filters' },
          h('button', { class: view === 'month' ? 'on' : '', onclick: () => { view = 'month'; draw(); } }, 'Month'),
          h('button', { class: view === 'focus' ? 'on' : '', onclick: () => { view = 'focus'; draw(); } }, '2 weeks'),
          h('span', { style: 'flex:1' }), ...nav),
        h('div', { class: 'tool calendar-filters' }, FILTERS.map(([k, l]) => h('button', { class: filter === k ? 'on' : '', onclick: () => { filter = k; draw(); } }, k === 'cpale' || k === 'integ' ? l + ' only' : l))),
        ...body),
      h('div', { class: 'tool' }, h('button', { onclick: exportIcs }, 'Google Calendar (.ics)'), h('span', { class: 'mut' }, 'One-way copy. Import the file into Google Calendar; export again after changes.'), h('span', { style: 'flex:1' }), h('a', { class: 'btnlink', href: '#/tasks' }, 'All tasks')),
      recovery);
  };
  try { await load(); draw(); } catch (error) { report(error, 'calendar'); }
}
