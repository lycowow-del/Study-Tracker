import { h, report } from './ui.js';
import * as db from './db.js';
import { localISO } from './model.js';
import { addDays } from './planner.js';
import { activeBlock, daysTo } from './sprint2.js';
import { normTask, taskEntry, classEntries, KIND_NAMES, isOverdue } from './tasks.js';

const mins = value => value ? value >= 60 ? `${Math.floor(value / 60)}h ${value % 60 ? value % 60 + 'm' : ''}` : `${value}m` : '—';
const dateLabel = iso => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const FILTERS = [['all', 'All'], ['cpale', 'CPALE'], ['integ', 'INTEG'], ['classes', 'Classes'], ['personal', 'Personal']];

export async function calendarPage(root) {
  let d, filter = 'all';
  const load = async () => {
    d = {
      blocks: await db.blocksCfg(), sessions: await db.all('sessions'), plan: await db.all('plan'),
      tasks: (await db.all('tasks')).map(t => normTask(t)), classes: await db.all('classes'),
      term: (await db.get('settings', 'integTerm')) || { start: '', end: '' },
      exam: ((await db.get('settings', 'exam')) || {}).date || ''
    };
  };
  const show = entry => filter === 'all' || (filter === 'classes' ? entry.type === 'class' : entry.kind === filter);
  const draw = () => {
    const today = localISO(), current = activeBlock(d.blocks, today);
    const from = current?.from || today, to = current?.to || addDays(today, 13);
    // Classes repeat weekly, so expand them across the visible range before grouping.
    const entries = [
      ...d.plan.filter(i => !i.removedAt).map(i => ({ type: 'plan', kind: 'cpale', date: i.date, title: i.name, subject: i.subject, minutes: i.minutes, done: i.done, id: i.id, gid: i.gid || '' })),
      ...d.tasks.filter(t => !t.removedAt && t.due).map(taskEntry),
      ...classEntries(d.classes, from, to, d.term)
    ];
    if (d.exam) entries.push({ type: 'exam', kind: 'cpale', date: d.exam, title: 'CPALE exam', subject: '' });
    const byDate = new Map();
    for (const entry of entries) if (entry.date && entry.date >= from && entry.date <= to) (byDate.get(entry.date) || byDate.set(entry.date, []).get(entry.date)).push(entry);
    const studied = new Map();
    for (const session of d.sessions) if (!session.removedAt) studied.set(session.date, (studied.get(session.date) || 0) + session.minutes);

    const blockState = block => !block.from || !block.to ? 'unset' : today < block.from ? 'upcoming' : today > block.to ? 'finished' : 'active';
    const blocks = h('section', { class: 'calendar-blocks', 'aria-label': 'Study blocks' },
      ...d.blocks.map((block, index) => {
        const state = blockState(block), total = block.from && block.to ? Math.max(1, daysTo(block.to, block.from) + 1) : 0;
        const elapsed = state === 'finished' ? total : state === 'upcoming' || !total ? 0 : Math.max(1, daysTo(today, block.from) + 1);
        return h('article', { class: `calendar-block calendar-${state}` },
          h('div', { class: 'calendar-block-top' }, h('span', {}, `BLOCK ${index + 1}`), h('b', {}, state === 'active' ? 'Current' : state)),
          h('h2', {}, block.name),
          h('p', {}, block.from && block.to ? `${dateLabel(block.from)} – ${dateLabel(block.to)}` : 'Dates not set'),
          total ? h('div', { class: 'calendar-progress', 'aria-label': `${Math.round(elapsed / total * 100)}% elapsed` }, h('i', { style: `width:${Math.min(100, elapsed / total * 100)}%` })) : null);
      }));

    const days = [];
    for (let i = 0; ; i++) { const date = addDays(from, i); if (date > to) break; days.push(date); }
    const rows = days.map(date => {
      const all = byDate.get(date) || [];
      const items = all.filter(show);
      const study = all.filter(e => e.type === 'plan'), planned = study.reduce((sum, item) => sum + (item.minutes || 0), 0);
      const actual = studied.get(date) || 0, done = study.filter(item => item.done).reduce((sum, item) => sum + (item.minutes || 0), 0);
      const status = date > today ? 'upcoming' : planned === 0 ? (actual > 0 ? 'unplanned' : 'open') : done >= planned ? 'done' : date === today ? 'today' : 'missed';
      return { date, items, planned, actual, done, status };
    });
    const totalPlanned = rows.reduce((sum, row) => sum + row.planned, 0), totalActual = rows.reduce((sum, row) => sum + row.actual, 0);
    const itemLine = entry => {
      if (entry.type === 'class') return h('div', { class: 'cal-entry cal-class' }, h('span', {}, `${entry.subject} · ${entry.start}–${entry.end}`), h('small', {}, entry.room || 'Class'));
      if (entry.type === 'exam') return h('div', { class: 'cal-entry cal-exam' }, h('span', {}, 'CPALE exam'), h('small', {}, d.exam ? dateLabel(d.exam) : ''));
      if (entry.type === 'task') return h('div', { class: 'cal-entry cal-task' }, h('span', {}, entry.title), h('small', {}, `${KIND_NAMES[entry.kind] || 'Task'}${entry.subject ? ' · ' + entry.subject : ''}${entry.minutes ? ' · ' + mins(entry.minutes) : ''}${entry.done ? ' · done' : ''}`),
        h('a', { class: 'btnlink', href: `#/study?track=${entry.kind === 'integ' ? 'integ' : 'cpale'}&subj=${encodeURIComponent(entry.subject || '')}&note=${encodeURIComponent(entry.title)}` }, '▶ Focus'));
      return h('div', { class: 'cal-entry' }, h('span', {}, `${entry.subject} · ${entry.title}`), h('small', {}, `${entry.minutes}m${entry.done ? ' · done' : ''}`),
        h('a', { class: 'btnlink', href: `#/study?track=cpale&subj=${encodeURIComponent(entry.subject || '')}&gid=${encodeURIComponent(entry.gid || '')}&note=${encodeURIComponent(entry.title)}` }, '▶ Focus'));
    };
    const dayCards = h('div', { class: 'calendar-days' }, ...rows.map(row =>
      h('article', { class: `calendar-day calendar-day-${row.status} ${row.date === today ? 'calendar-day-current' : ''}` },
        h('div', { class: 'calendar-day-head' }, h('strong', {}, dateLabel(row.date)), h('span', {}, row.status)),
        h('div', { class: 'calendar-day-time' }, h('b', {}, mins(row.actual)), h('span', {}, `of ${mins(row.planned)} planned`)),
        row.planned ? h('div', { class: 'calendar-progress' }, h('i', { style: `width:${Math.min(100, row.done / row.planned * 100)}%` })) : null,
        h('div', { class: 'calendar-day-items' }, ...row.items.slice(0, 3).map(itemLine),
          row.items.length > 3 ? h('small', { class: 'mut' }, `+${row.items.length - 3} more`) : null,
          !row.items.length ? h('small', { class: 'mut' }, row.actual ? 'Unplanned study logged' : 'Nothing planned') : null))));

    const missed = d.plan.filter(item => !item.removedAt && item.date < today && !item.done);
    const overdue = d.tasks.filter(t => !t.removedAt && isOverdue(t, today));
    const recovery = h('section', { class: 'panel calendar-recovery' }, h('div', { class: 'calendar-section-head' },
      h('div', {}, h('h2', {}, 'Needs attention'), h('p', { class: 'mut' }, 'Unfinished study work and overdue tasks.')),
      h('span', { class: 'calendar-count' }, String(missed.length + overdue.length))),
      missed.length || overdue.length ? h('div', { class: 'calendar-recovery-list' },
        ...overdue.slice(0, 8).map(t => h('div', {}, h('div', {}, h('strong', {}, t.title), h('span', {}, `${KIND_NAMES[t.kind]} · due ${dateLabel(t.due)}`)),
          h('a', { class: 'btnlink', href: '#/tasks' }, 'Open tasks'))),
        ...missed.slice(0, 8).map(item => h('div', {}, h('div', {}, h('strong', {}, item.name), h('span', {}, `${dateLabel(item.date)} · ${item.subject} · ${item.minutes}m`)),
          h('a', { class: 'btnlink', href: `#/study?subj=${encodeURIComponent(item.subject)}&gid=${encodeURIComponent(item.gid || '')}` }, 'Start')))) :
        h('p', { class: 'calendar-clear' }, 'You are all caught up.'),
      missed.length + overdue.length > 8 ? h('p', { class: 'mut' }, `And ${missed.length + overdue.length - 8} more items.`) : null);

    const examDays = d.exam ? daysTo(d.exam, today) : null;
    const examTone = examDays == null ? '' : examDays <= 30 ? 'countdown-soon' : examDays <= 60 ? 'countdown-near' : '';
    // The blocks are not just labels: they set the pace the Planner follows, so the page says what each one is for.
    const blockGuide = h('div', { class: 'calendar-block-guide' },
      h('p', { class: 'mut' }, 'Completion covers the syllabus once. Mastery drills weak topics. Pre-week adds timed practice. Final week is recall and rest. These dates drive the Planner.'),
      h('a', { class: 'btnlink', href: '#/settings' }, 'Set block dates'));
    root.replaceChildren(
      h('header', { class: 'calendar-hero' },
        h('div', {}, h('span', {}, 'STUDY TIMELINE'), h('h1', {}, 'Calendar'), h('p', {}, current ? `${current.name} is active now. Keep the week realistic and recover missed work intentionally.` : 'Study blocks, classes, tasks and the next two weeks in one place.')),
        h('div', { class: 'calendar-countdown ' + examTone }, h('strong', {}, d.exam ? examDays < 0 ? 'Passed' : String(examDays) : '—'), h('span', {}, d.exam ? 'days to CPALE' : 'exam date not set'), h('a', { href: '#/settings' }, d.exam ? dateLabel(d.exam) : 'Set in Settings'))),
      blockGuide,
      blocks,
      h('section', { class: 'panel calendar-schedule' },
        h('div', { class: 'calendar-section-head' }, h('div', {}, h('h2', {}, current ? current.name : 'Next 14 days'), h('p', { class: 'mut' }, `${mins(totalPlanned)} planned · ${mins(totalActual)} studied`)), h('a', { class: 'btnlink', href: '#/planner' }, 'Edit plan')),
        h('div', { class: 'tool calendar-filters' }, FILTERS.map(([k, l]) => h('button', { class: filter === k ? 'on' : '', onclick: () => { filter = k; draw(); } }, l)), h('span', { style: 'flex:1' }), h('a', { class: 'btnlink', href: '#/tasks' }, 'All tasks')),
        dayCards),
      recovery);
  };
  try { await load(); draw(); } catch (error) { report(error, 'calendar'); }
}
