import { h, report, hint } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, screenGroups, progress, localISO } from './model.js';
import { buildEvidence, analyze, buildSources } from './analytics.js';
import { recommend, deadlines, activityFeed, weekMinutes } from './reco.js';
import { weekSummary } from './planner.js';
import { activeBlock, daysTo } from './sprint2.js';
import { getSubj, setSubj } from './views.js';
const COL = { Mastered: '#3ddc84', Developing: '#ffb454', Weak: '#ff6b6b', 'Too little evidence': '#5b646c' };
const fmt = x => x == null ? '–' : (+x.toFixed(1)) + '%';
const hrs = m => (m / 60).toFixed(1);
const pill = s => h('span', { class: 'fl', style: `background:${COL[s]};margin:0;color:${s === 'Too little evidence' ? '#fff' : '#000'}` }, s);

export async function dashboardPage(root) {
  const S = { subj: getSubj(), snz: false, more: false };
  let d;
  const load = async () => {
    d = { nodes: await db.all('nodes'), rounds: await db.all('rounds'), screenings: await db.all('screenings'), assessments: await db.all('assessments'), rows: await db.all('assessmentRows'),
      subs: await db.all('subjects'), types: await db.assessTypes(), sessions: await db.all('sessions'), plan: await db.all('plan'), cfg: await db.planCfg(), prog: await db.all('progress'), cS: await db.screenCfg(), cA: await db.analyticsCfg(),
      exam: ((await db.get('settings', 'exam')) || {}).date || '', snoozed: ((await db.get('settings', 'snoozed')) || {}).items || {}, blocks: await db.blocksCfg() };
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const draw = () => {
    root.replaceChildren();
    const now = new Date(), { cS, cA } = d, done = id => d.prog.some(p => p.id === id && p.done);
    const selfOf = id => (d.prog.find(p => p.id === id) || {}).self;
    const skip = new Set(d.types.filter(t => !t.countsTowardMastery).map(t => t.id)), ev = buildEvidence({ ...d, skipTypes: skip });
    const data = SUBJECTS.map(s => {
      const groups = screenGroups(d.nodes, s);
      if (!groups.length) return { s, groups };
      return { s, groups, res: analyze({ groups, items: ev.items, excluded: ev.excluded, cA, cS, now }), cov: progress(groups.flatMap(g => g.files), done) };
    });
    const cur = data.find(x => x.s === S.subj), P = (title, ...k) => h('div', { class: 'panel' }, h('h2', {}, title), ...k);
    const examIn = h('input', { type: 'date', value: d.exam, 'aria-label': 'CPALE exam date' });
    examIn.addEventListener('change', () => run(() => db.put('settings', { key: 'exam', date: examIn.value }), 'exam date'));
    const dl = deadlines(d.subs, d.exam, now).filter(x => !/ target$/.test(x.label)), nx = dl.find(x => x.days >= 0) || dl[0];
    const blk = activeBlock(d.blocks, localISO(now)), blkLeft = blk ? daysTo(blk.to, localISO(now)) : null;
    const wk = weekMinutes(d.assessments, now), ws = weekSummary({ today: localISO(now), cfg: d.cfg, sessions: d.sessions, plan: d.plan });
    const kpi = (value, label, tip) => h('div', { class: 'kpi' }, h('b', {}, value), h('span', {}, label), tip ? hint(tip) : null);
    root.append(h('div', { class: 'tabs' }, SUBJECTS.map(id => h('button', { class: id === S.subj ? 'on' : '', onclick: () => { S.subj = id; setSubj(id); draw(); } }, id))),
      h('div', { class: 'hrow1' }, h('h1', { style: 'margin:0' }, 'Command Center: ' + S.subj),
        hint('Coverage counts the notes you ticked. Readiness counts only measured results from screening and assessments. They are kept separate on purpose.')),
      h('div', { class: 'strip' },
        h('div', { class: 'kpi' }, examIn, h('span', {}, 'exam date')),
        blk ? kpi(blk.name, blk.state === 'current' ? (blkLeft == null ? 'current block' : blkLeft < 0 ? 'block over' : `block ends in ${blkLeft} days`)
            : blk.state === 'upcoming' ? `starts in ${daysTo(blk.from, localISO(now))} days` : 'finished',
            'Study block from Settings. Blocks replace the per-subject target dates.')
          : kpi(nx ? (nx.days < 0 ? 'passed' : nx.days + ' days') : '–', nx ? nx.label : 'no deadline',
            'Set the CPALE exam date here. Set the four study blocks in Settings to see the current phase here instead.'),
        kpi(hrs(ws.actual) + ' h', `studied of ${hrs(ws.target)} h`, 'From the study log in Planner. Weekly capacity is set there too.'),
        kpi(hrs(ws.planned) + ' h', 'planned', 'Planned blocks for this week from Planner.'),
        kpi(String(ws.rows.filter(r => r.status === 'missed').length), 'missed days', 'Days this week whose planned block was not marked done.')));

    if (cur.groups.length) {
      const hasScr = d.rounds.some(r => !r.removedAt && r.subject === S.subj && d.screenings.some(s => s.roundId === r.id && s.total > 0));
      const rec = recommend({ per: cur.res.per, cS, cA, now, hasScreening: hasScr, subject: S.subj, snoozed: d.snoozed, ticked: p => p.g.files.filter(f => done(f.id)).length, self: selfOf });
      const snooze = (id, until) => run(() => db.put('settings', { key: 'snoozed', items: { ...d.snoozed, [id]: until } }), 'snooze');
      const card = (r, isSnoozed) => h('div', { class: 'rec' },
        h('span', { class: 'rt' }, r.title), hint(r.why),
        h('a', { class: 'btnlink', href: r.link, onclick: () => setSubj(S.subj) }, 'Open'),
        isSnoozed ? h('button', { onclick: () => snooze(r.id, '') }, 'Restore') : h('button', { onclick: () => snooze(r.id, new Date(now.getTime() + 7 * 864e5).toISOString()) }, 'Snooze'));
      const shown = S.more ? rec.items : rec.items.slice(0, 4);
      root.append(P('Next actions', shown.length ? shown.map(r => card(r, false)) : h('div', {}, 'Nothing to recommend right now.'),
        rec.items.length > 4 ? h('button', { onclick: () => { S.more = !S.more; draw(); } }, S.more ? 'Show fewer' : `Show all ${rec.items.length}`) : null,
        rec.snoozed.length ? h('div', { class: 'tool' }, h('button', { onclick: () => { S.snz = !S.snz; draw(); } }, `${S.snz ? 'Hide' : 'Show'} snoozed (${rec.snoozed.length})`)) : null,
        S.snz ? rec.snoozed.map(r => card(r, true)) : null));
    } else root.append(P('Next actions', h('div', { class: 'mut' }, `${S.subj} has no syllabus yet. Add topics in Syllabus.`)));

    root.append(P('Readiness by subject',
      h('table', {}, h('tr', {}, ['Subject', 'Mastered', 'Developing', 'Weak', 'Too little', 'Notes'].map(x => h('th', {}, x))),
        data.map(x => h('tr', {}, h('td', {}, x.s), x.groups.length
          ? [x.res.counts.Mastered, x.res.counts.Developing, x.res.counts.Weak, x.res.counts['Too little evidence'], `${x.cov.done}/${x.cov.total}`].map(v => h('td', {}, v))
          : h('td', { colspan: 5, class: 'mut' }, 'no syllabus yet'))))));

    const weakest = cur.groups.length ? cur.res.per.filter(p => p.Q >= cS.minQ && p.S != null).sort((a, b) => a.S - b.S).slice(0, 5) : [];
    const src = cur.groups.length ? buildSources({ rounds: d.rounds, screenings: d.screenings, assessments: d.assessments, rows: d.rows, subject: S.subj, skipTypes: skip }).slice(-5).reverse() : [];
    const feed = activityFeed({ assessments: d.assessments, rounds: d.rounds, progress: d.prog, nodes: d.nodes });
    root.append(h('details', { class: 'more' }, h('summary', {}, 'More detail: weakest subtopics, results, activity'),
      h('div', { class: 'grid', style: 'margin-top:8px' },
        P(`Weakest subtopics (${S.subj})`, weakest.length ? h('table', {}, weakest.map(p => h('tr', {}, h('td', {}, p.g.group.name), h('td', {}, fmt(p.S)), h('td', { class: 'mut' }, `${p.Q} q`), h('td', {}, pill(p.status))))) : h('div', { class: 'mut' }, `Shows once a subtopic has ${cS.minQ}+ questions.`)),
        P(`Recent results (${S.subj})`, src.length ? src.map(s => h('div', {}, `${s.name} · ${s.date} · ${fmt(s.score)}`, h('div', { class: 'bar' }, h('i', { style: `width:${s.score}%` })))) : h('div', { class: 'mut' }, 'No results yet.')),
        P('Recent activity', feed.length ? feed.map(e => h('div', {}, h('span', { class: 'mut' }, e.ts.slice(0, 10) + ' '), e.text)) : h('div', { class: 'mut' }, 'Nothing yet.')),
        P('Assessment time', h('div', {}, `${wk.minutes} min in ${wk.count} assessment${wk.count === 1 ? '' : 's'}, last 7 days`),
          hint('Separate from the study log: assessment minutes are not added to planned hours.')))));
  };
  try { await load(); draw(); } catch (e) { report(e, 'dashboard'); }
}
