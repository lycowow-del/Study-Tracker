import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, localISO } from './model.js';
import { KIND_NAMES, KINDS, VIEWS, normTask, filterTasks, counts, isOverdue } from './tasks.js';
import { isDate } from './sprint2.js';

const uid = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const dateLabel = iso => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const dur = m => (m ? (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ' ' + m % 60 + 'm' : ''}` : m + 'm') : '–');

export async function tasksPage(root) {
  const S = { view: 'open', subject: '', kind: '' };
  let tasks = [], form = { title: '', subject: '', kind: 'cpale', due: localISO(), minutes: '' };
  const load = async () => { tasks = (await db.all('tasks')).map(t => normTask(t)); };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const add = () => {
    const title = form.title.trim();
    if (!title) { toast('Give the task a title.', 'err'); return; }
    if (form.due && !isDate(form.due)) { toast('Enter a real due date.', 'err'); return; }
    run(() => db.put('tasks', normTask({ ...form, title, id: uid(), createdAt: new Date().toISOString() })), 'add task');
    form = { ...form, title: '', minutes: '' };
  };
  const draw = () => {
    const today = localISO(), c = counts(tasks, today), list = filterTasks(tasks, { view: S.view, subject: S.subject, today }).filter(t => !S.kind || t.kind === S.kind);
    const title = h('input', { type: 'text', value: form.title, placeholder: 'What needs doing?', 'aria-label': 'Task title' });
    title.addEventListener('change', () => { form.title = title.value; });
    title.addEventListener('keydown', e => { if (e.key === 'Enter') { form.title = title.value; add(); } });
    const subject = h('select', { 'aria-label': 'Task subject' }, [['', 'No subject'], ...SUBJECTS.map(s => [s, s])].map(([v, l]) => h('option', { value: v, selected: form.subject === v }, l)));
    subject.addEventListener('change', () => { form.subject = subject.value; });
    const kind = h('select', { 'aria-label': 'Task type' }, KINDS.map(k => h('option', { value: k, selected: form.kind === k }, KIND_NAMES[k])));
    kind.addEventListener('change', () => { form.kind = kind.value; });
    const due = h('input', { type: 'date', value: form.due, 'aria-label': 'Due date' });
    due.addEventListener('change', () => { form.due = due.value; });
    const minutes = h('input', { type: 'number', min: 0, max: 600, step: 5, value: form.minutes, placeholder: 'min', 'aria-label': 'Minutes' });
    minutes.addEventListener('change', () => { form.minutes = minutes.value; });
    const filterSubj = h('select', { 'aria-label': 'Filter by subject' }, [['', 'All subjects'], ...SUBJECTS.map(s => [s, s])].map(([v, l]) => h('option', { value: v, selected: S.subject === v }, l)));
    filterSubj.addEventListener('change', () => { S.subject = filterSubj.value; draw(); });
    const filterKind = h('select', { 'aria-label': 'Filter by track' }, [['', 'All tracks'], ...KINDS.map(k => [k, KIND_NAMES[k]])].map(([v, l]) => h('option', { value: v, selected: S.kind === v }, l)));
    filterKind.addEventListener('change', () => { S.kind = filterKind.value; draw(); });

    const rows = list.map(t => {
      const box = h('input', { type: 'checkbox', checked: t.done, 'aria-label': 'Done: ' + t.title });
      box.addEventListener('change', () => run(() => db.put('tasks', { ...t, done: box.checked }), 'task done'));
      return h('tr', { class: t.done ? 'task-done' : isOverdue(t, today) ? 'task-overdue' : '' },
        h('td', {}, box), h('td', {}, t.title), h('td', { class: 'mut' }, t.subject || '–'),
        h('td', {}, h('span', { class: 'task-kind kind-' + t.kind }, KIND_NAMES[t.kind])),
        h('td', { class: 'mut' }, t.due ? dateLabel(t.due) : '–'), h('td', { class: 'mut' }, dur(t.minutes)),
        h('td', {}, h('a', { class: 'btnlink', href: `#/study?track=${t.kind === 'integ' ? 'integ' : 'cpale'}&subj=${encodeURIComponent(t.subject || '')}&note=${encodeURIComponent(t.title)}` }, '▶ Focus'), ' ', h('button', { 'aria-label': 'Remove task', onclick: () => { if (confirm(`Remove "${t.title}"?`)) run(() => db.del('tasks', t.id), 'remove task'); } }, '×')));
    });
    root.replaceChildren(
      h('header', { class: 'planner-header' }, h('h1', {}, 'Tasks'), h('p', {}, 'One list for CPALE, INTEG and personal work. The calendar and the planner read the same tasks.')),
      h('section', { class: 'panel' },
        h('div', { class: 'task-form' }, title, subject, kind, due, minutes, h('button', { class: 'btn-primary', onclick: add }, '+ Add task')),
        h('div', { class: 'integ-cards' },
          h('div', { class: 'integ-card' }, h('span', {}, 'Open'), h('strong', {}, String(c.open)), h('small', {}, 'not done')),
          h('div', { class: 'integ-card' }, h('span', {}, 'Today'), h('strong', {}, String(c.today)), h('small', {}, 'due today')),
          h('div', { class: 'integ-card ' + (c.overdue ? 'bad' : '') }, h('span', {}, 'Overdue'), h('strong', {}, String(c.overdue)), h('small', {}, 'past the date')))),
      h('section', { class: 'panel', style: 'margin-top:10px' },
        h('div', { class: 'tool task-filters' }, VIEWS.map(([k, l]) => h('button', { class: S.view === k ? 'on' : '', onclick: () => { S.view = k; draw(); } }, l)), h('span', { style: 'flex:1' }), filterKind, filterSubj),
        list.length ? h('div', { class: 'table-scroll' }, h('table', { class: 'task-table' },
          h('tr', {}, ['', 'Task', 'Subject', 'Type', 'Due', 'Time', ''].map(x => h('th', {}, x))), ...rows))
          : h('p', { class: 'mut' }, S.view === 'done' ? 'No finished tasks yet.' : 'Nothing here. Add a task above.')),
      h('p', { class: 'mut' }, 'Tasks with a due date appear on the Calendar. Overdue tasks are listed under Needs attention.'));
  };
  try { await load(); draw(); } catch (e) { report(e, 'tasks'); }
}
