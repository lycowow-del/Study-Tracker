import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, kidsOf, filesUnder, depthOf, nodeTrack } from './model.js';
import { getSubj, setSubj } from './views.js';
import { selfPct } from './sprint2.js';

// Screening is confidence only: one 1-10 rating per row. Leaves (the deepest notes rows) are the
// unit, so you can rate 4100 Inventories and also 4101 Retail method, not just the chapter. The
// rating is stored on that row and saved the moment you pick it.
export async function screening(root) {
  const S = { subj: getSubj(), only: 'all' };
  let nodes, prog;
  const load = async () => {
    nodes = await db.all('nodes');
    prog = Object.fromEntries((await db.all('progress')).map(p => [p.id, p]));
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const rating = id => { const v = Number((prog[id] || {}).self); return Number.isInteger(v) && v >= 1 && v <= 10 ? v : null; };

  // Every leaf in the subject, in syllabus order, with its depth for indentation.
  const units = () => {
    const out = [], kids = kidsOf(nodes.filter(n => nodeTrack(n) === 'cpale'));
    for (const t of (kids.get('root:' + S.subj) || [])) {
      for (const g of (kids.get(t.id) || [])) {
        if (g.kind !== 'group') continue;
        for (const f of filesUnder(g.id, kids)) out.push({ node: f, topic: t, group: g, depth: depthOf(nodes, f.id) });
      }
    }
    return out;
  };

  const draw = () => {
    root.replaceChildren();
    const U = units();
    const rated = U.filter(u => rating(u.node.id) != null);
    root.append(
      h('div', { class: 'tabs' }, SUBJECTS.map(id => h('button', { class: id === S.subj ? 'on' : '', onclick: () => { S.subj = id; setSubj(id); draw(); } }, id))),
      h('h1', {}, 'Rate: ' + S.subj),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'How confident are you in each subtopic? 1 means no idea, 10 means you could teach it. This is your own rating, so there is nothing to sit and no test to pass. Rate the rows you know, come back to the rest later. A row can be rated even when it holds smaller rows underneath it.'));

    if (!U.length) { root.append(h('p', { class: 'mut' }, 'This subject has no subtopics yet. Add them in Syllabus first.')); return; }

    const pct = U.length ? Math.round(100 * rated.length / U.length) : 0;
    root.append(h('section', { class: 'panel' },
      h('div', { class: 'hrow1', style: 'justify-content:space-between;margin:0 0 6px' },
        h('strong', {}, `${rated.length} of ${U.length} rated`),
        h('span', { class: 'mut' }, U.length - rated.length ? `${U.length - rated.length} left` : 'all done')),
      h('div', { class: 'bar', style: 'height:10px' }, h('i', { style: `width:${pct}%` })),
      h('div', { class: 'mut', style: 'margin-top:8px' }, 'Your ratings count as light evidence in Analytics. A quiz or assessment you log later becomes the stronger evidence for that subtopic, so a good rating never hides a weak result.'),
      h('div', { class: 'tool' }, h('span', { class: 'mut' }, 'Show:'), ...[['all', 'Everything'], ['low', 'Rated 1–4'], ['unrated', 'Not rated yet']].map(([k, l]) => h('button', { class: S.only === k ? 'on' : '', onclick: () => { S.only = k; draw(); } }, l)))));

    const rowsFor = U.filter(u => {
      if (S.only === 'unrated') return rating(u.node.id) == null;
      if (S.only === 'low') { const r = rating(u.node.id); return r != null && r <= 4; }
      return true;
    });
    if (!rowsFor.length) { root.append(h('p', { class: 'mut' }, S.only === 'unrated' ? 'Every subtopic is rated.' : 'Nothing here yet.')); return; }

    const tbl = h('table', { class: 'scr' }, h('tr', {}, ['Subtopic', 'Code', 'Confidence', 'As a percent', ''].map(x => h('th', {}, x))));
    let lastTopic = null;
    for (const u of rowsFor) {
      if (u.topic.id !== lastTopic) { lastTopic = u.topic.id; tbl.append(h('tr', { class: 'tr-topic' }, h('td', { colspan: 5 }, u.topic.name))); }
      const cur = rating(u.node.id);
      const sel = h('select', { class: 'self', 'aria-label': 'Confidence for ' + u.node.name },
        [['', 'Rate 1–10'], ...[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => [String(n), `${n} — ${n >= 8 ? 'confident' : n >= 5 ? 'getting there' : 'not yet'}`])].map(([v, l]) => h('option', { value: v, selected: String(cur ?? '') === v }, l)));
      sel.addEventListener('change', () => run(async () => {
        const base = prog[u.node.id] || { id: u.node.id, done: false, link: '', comment: '', flags: [] };
        await db.put('progress', { ...base, self: sel.value === '' ? null : Number(sel.value), updatedAt: new Date().toISOString() });
        toast(sel.value === '' ? 'Rating cleared' : `${u.node.name}: ${sel.value}/10`);
      }, 'self rating'));
      tbl.append(h('tr', {}, h('td', { style: `padding-left:${Math.max(0, (u.depth - 1) * 16)}px` }, u.node.name), h('td', { class: 'mut' }, u.node.code || '–'),
        h('td', {}, sel), h('td', { class: 'mut' }, cur == null ? '–' : selfPct(cur) + '%'),
        h('td', { class: 'mut' }, cur != null && cur <= 4 ? 'practice this soon' : '')));
    }
    root.append(h('section', { class: 'panel', style: 'margin-top:12px' }, h('h2', {}, 'Rate each subtopic'), tbl));
  };
  await load(); draw();
}
