// Calendar page (S3-S4): the four study blocks, the days inside the one running now, and missed work.
import { h, report } from './ui.js';
import * as db from './db.js';
import { localISO } from './model.js';
import { addDays } from './planner.js';
import { activeBlock, daysTo } from './sprint2.js';

export async function calendarPage(root) {
  let d;
  const load = async () => { d = { blocks: await db.blocksCfg(), sessions: await db.all('sessions'), plan: await db.all('plan'), cfg: await db.planCfg(), exam: ((await db.get('settings', 'exam')) || {}).date || '' }; };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const draw = () => {
    root.replaceChildren();
    const today = localISO(), blk = activeBlock(d.blocks, today);
    const blockCard = (b) => {
      const left = daysTo(b.to, today), state = b.from && b.to ? (today < b.from ? 'upcoming' : today > b.to ? 'finished' : 'now') : 'unset';
      return h('div', { class: 'panel', style: 'margin-top:10px' },
        h('h2', {}, b.name), h('div', { class: 'mut' }, b.from && b.to ? `${b.from} to ${b.to}` : 'No dates set'),
        state === 'now' ? h('div', {}, h('b', {}, left < 0 ? 'Block ended' : left + ' day(s) left')) :
        state === 'upcoming' ? h('div', {}, `Starts in ${daysTo(b.from, today)} day(s)`) : state === 'finished' ? h('div', { class: 'mut' }, 'Finished') : h('div', { class: 'mut' }, 'Set the dates in Settings.'));
    };
    root.append(h('h1', {}, 'Calendar'),
      h('div', { class: 'mut' }, 'Blocks replace the per-subject target dates. Set or change them in Settings.'),
      ...d.blocks.map(blockCard));
    const from = blk && blk.from ? blk.from : today, to = blk && blk.to ? blk.to : addDays(today, 13);
    const days = [];
    for (let i = 0; ; i++) { const dd = addDays(from, i); if (dd > to) break; days.push(dd); }
    const byDate = new Map();
    for (const p of d.plan) if (!p.removedAt) (byDate.get(p.date) || byDate.set(p.date, []).get(p.date)).push(p);
    const sessByDate = new Map();
    for (const s of d.sessions) if (!s.removedAt) sessByDate.set(s.date, (sessByDate.get(s.date) || 0) + s.minutes);
    const rows = days.map(dd => {
      const its = byDate.get(dd) || [], planned = its.reduce((a, p) => a + p.minutes, 0), actual = sessByDate.get(dd) || 0, done = its.filter(p => p.done).reduce((a, p) => a + p.minutes, 0);
      const status = dd > today ? 'upcoming' : planned === 0 ? (actual > 0 ? 'unplanned' : 'none') : done >= planned ? 'done' : dd === today ? 'today' : 'missed';
      return { dd, planned, actual, done, status, n: its.length };
    });
    root.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, blk ? `Days in ${blk.name}` : 'Next 14 days'),
      h('table', {}, h('tr', {}, ['Date', 'Planned', 'Done', 'Studied', 'Status'].map(x => h('th', {}, x))),
        rows.map(r => h('tr', {}, h('td', {}, r.dd), h('td', {}, r.planned ? r.planned + ' min' : '–'), h('td', {}, r.done ? r.done + ' min' : '–'),
          h('td', {}, r.actual ? r.actual + ' min' : '–'), h('td', {}, r.status)))),
      h('div', { class: 'mut', style: 'margin-top:6px' }, `Total planned ${rows.reduce((a, r) => a + r.planned, 0)} min · studied ${rows.reduce((a, r) => a + r.actual, 0)} min`)));
    const missed = d.plan.filter(p => !p.removedAt && p.date < today && !p.done);
    if (missed.length) root.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, `Missed work (${missed.length})`),
      missed.slice(0, 20).map(p => h('div', {}, `${p.date} · ${p.subject} · ${p.name} (${p.minutes} min)`)),
      missed.length > 20 ? h('div', { class: 'mut' }, `…and ${missed.length - 20} more`) : null));
    if (d.exam) root.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'CPALE exam'), h('div', {}, d.exam),
      h('div', { class: 'mut' }, daysTo(d.exam, today) == null ? '' : daysTo(d.exam, today) + ' day(s) from today')));
  };
  try { await load(); draw(); } catch (e) { report(e, 'calendar'); }
}