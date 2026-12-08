import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, screenGroups } from './model.js';
import { getSubj, setSubj } from './views.js';
import { selfPct } from './sprint2.js';

// Screening is confidence only: one 1-10 rating per subtopic. No quiz, no rounds, nothing mandatory.
// The rating is stored on the progress record for that subtopic, so it is saved the moment you pick it.
export async function screening(root) {
  const S = { subj: getSubj(), only: 'all' };
  let nodes, prog;
  const load = async () => {
    nodes = await db.all('nodes');
    prog = Object.fromEntries((await db.all('progress')).map(p => [p.id, p]));
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const rating = id => { const v = Number((prog[id] || {}).self); return Number.isInteger(v) && v >= 1 && v <= 10 ? v : null; };

  const draw = () => {
    root.replaceChildren();
    const G = screenGroups(nodes, S.subj);
    const rated = G.filter(g => rating(g.group.id) != null);
    root.append(
      h('div', { class: 'tabs' }, SUBJECTS.map(id => h('button', { class: id === S.subj ? 'on' : '', onclick: () => { S.subj = id; setSubj(id); draw(); } }, id))),
      h('h1', {}, 'Screening: ' + S.subj),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'How confident are you in each subtopic? 1 means no idea, 10 means you could teach it. This is your own rating, so there is nothing to sit and no test to pass. Rate a few now, come back to the rest later.'));

    if (!G.length) { root.append(h('p', { class: 'mut' }, 'This subject has no subtopics yet. Add them in Syllabus first.')); return; }

    const pct = G.length ? Math.round(100 * rated.length / G.length) : 0;
    root.append(h('section', { class: 'panel' },
      h('div', { class: 'hrow1', style: 'justify-content:space-between;margin:0 0 6px' },
        h('strong', {}, `${rated.length} of ${G.length} rated`),
        h('span', { class: 'mut' }, G.length - rated.length ? `${G.length - rated.length} left` : 'all done')),
      h('div', { class: 'bar', style: 'height:10px' }, h('i', { style: `width:${pct}%` })),
      h('div', { class: 'mut', style: 'margin-top:8px' }, 'Your ratings count as light evidence in Analytics. A quiz or assessment you log later becomes the stronger evidence for that subtopic, so a good rating never hides a weak result.'),
      h('div', { class: 'tool' }, h('span', { class: 'mut' }, 'Show:'), ...[['all', 'Everything'], ['low', 'Rated 1–4'], ['unrated', 'Not rated yet']].map(([k, l]) => h('button', { class: S.only === k ? 'on' : '', onclick: () => { S.only = k; draw(); } }, l)))));

    const rowsFor = G.filter(g => {
      if (S.only === 'unrated') return rating(g.group.id) == null;
      if (S.only === 'low') { const r = rating(g.group.id); return r != null && r <= 4; }
      return true;
    });
    if (!rowsFor.length) { root.append(h('p', { class: 'mut' }, S.only === 'unrated' ? 'Every subtopic is rated.' : 'Nothing here yet.')); return; }

    const tbl = h('table', { class: 'scr' }, h('tr', {}, ['Subtopic', 'Files', 'Confidence', 'As a percent', ''].map(x => h('th', {}, x))));
    let lastTopic = null;
    for (const g of rowsFor) {
      if (g.topic.id !== lastTopic) { lastTopic = g.topic.id; tbl.append(h('tr', { class: 'tr-topic' }, h('td', { colspan: 5 }, g.topic.name))); }
      const cur = rating(g.group.id);
      const sel = h('select', { class: 'self', 'aria-label': 'Confidence for ' + g.group.name },
        [['', 'Rate 1–10'], ...[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => [String(n), `${n} — ${n >= 8 ? 'confident' : n >= 5 ? 'getting there' : 'not yet'}`])]
          .map(([v, l]) => h('option', { value: v, selected: String(cur ?? '') === v }, l)));
      sel.addEventListener('change', () => run(async () => {
        const base = prog[g.group.id] || { id: g.group.id, done: false, link: '', comment: '', flags: [] };
        await db.put('progress', { ...base, self: sel.value === '' ? null : Number(sel.value), updatedAt: new Date().toISOString() });
        toast(sel.value === '' ? 'Rating cleared' : `${g.group.name}: ${sel.value}/10`);
      }, 'self rating'));
      tbl.append(h('tr', {}, h('td', {}, g.group.name), h('td', { class: 'mut' }, g.size), h('td', {}, sel),
        h('td', { class: 'mut' }, cur == null ? '–' : selfPct(cur) + '%'),
        h('td', { class: 'mut' }, cur != null && cur <= 4 ? 'practice this soon' : '')));
    }
    root.append(h('section', { class: 'panel', style: 'margin-top:12px' }, h('h2', {}, 'Rate each subtopic'), tbl));
  };
  await load(); draw();
}
