import { h, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, screenGroups, progress, localISO, depthOf } from './model.js';
import { buildEvidence, analyze, bucket, nextAction, buildSources, velocity, consistency, retentionPairs, retentionSummary, calibration, errorShare, dayNum, statsFor } from './analytics.js';
import { getSubj, setSubj } from './views.js';
import { phasesFor, integTopics, subjectMastery, matchTopics } from './integ-topics.js';
const COL = { Mastered: '#3ddc84', Developing: '#ffb454', Weak: '#ff6b6b', 'Too little evidence': '#5b646c' };
const fmt = x => x == null ? '–' : (+x.toFixed(1)) + '%';
const NS = 'http://www.w3.org/2000/svg';
const svg = (t, a = {}, ...k) => { const e = document.createElementNS(NS, t); for (const [n, v] of Object.entries(a)) e.setAttribute(n, v); for (const c of k.flat()) if (c != null) e.append(c); return e; };
const sgn = x => (x > 0 ? '+' : '') + (+x.toFixed(1));
function trendChart(src, cS) {
  const W = 700, H = 260, L = 40, R = 12, T = 12, B = 30, days = src.map(s => dayNum(s.date)), d0 = Math.min(...days), span = Math.max(1, Math.max(...days) - d0);
  const X = s => L + (src.length === 1 ? (W - L - R) / 2 : (dayNum(s.date) - d0) / span * (W - L - R)), Y = v => T + (1 - v / 100) * (H - T - B);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': 'Score trend chart' });
  for (const v of [0, 25, 50, 75, 100]) g.append(svg('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: '#e6e5ed' }), svg('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', fill: '#605b70', 'font-size': 10 }, v + '%'));
  for (const [v, c] of [[cS.weakBelow, '#ff6b6b'], [cS.strongFrom, '#3ddc84']]) g.append(svg('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: c, 'stroke-dasharray': '4 4', opacity: .7 }));
  const fa = src.filter(s => s.attempt === 'first');
  if (fa.length > 1) g.append(svg('polyline', { points: fa.map(s => `${X(s)},${Y(s.score)}`).join(' '), fill: 'none', stroke: '#3ddc84', 'stroke-width': 1.5, opacity: .6 }));
  for (const s of src) {
    const tip = svg('title', {}, `${s.name} (${s.date}): ${+s.score.toFixed(1)}% of ${s.total} questions${s.attempt === 'repeat' ? ', repeat attempt' : ''}`), x = X(s), y = Y(s.score);
    g.append(svg('circle', { cx: x, cy: y, r: 5, fill: s.attempt === 'repeat' ? 'none' : '#3ddc84', stroke: '#3ddc84', 'stroke-width': 2 }, tip));
  }
  for (const [s, a] of [[src[0], 'start'], [src[src.length - 1], 'end']]) g.append(svg('text', { x: X(s), y: H - 8, 'text-anchor': src.length === 1 ? 'middle' : a, fill: '#605b70', 'font-size': 10 }, s.date));
  return g;
}
const note = t => h('details', { class: 'mut', style: 'margin-top:6px' }, h('summary', {}, 'How this is calculated'), h('div', {}, t));
const pill = (s, sub) => h('span', { class: 'fl', style: `background:${COL[s]};margin:0;color:${s === 'Too little evidence' ? '#fff' : '#000'}` }, s + (sub ? ` (${sub.toLowerCase()})` : ''));
const big = (n, label, tone) => h('div', { class: 'kpicard' }, h('div', {}, h('div', { class: 'val', style: tone ? `color:${tone}` : '' }, String(n)), h('div', { class: 'lbl' }, label)));

export async function analyticsPage(root) {
  const S = { subj: getSubj(), diff: '', open: new Set() };
  let d;
  const load = async () => {
    d = { nodes: await db.all('nodes'), rounds: await db.all('rounds'), screenings: await db.all('screenings'), assessments: await db.all('assessments'), rows: await db.all('assessmentRows'), subs: await db.all('subjects'), cats: await db.errCats(), sessions: await db.all('sessions'), goals: await db.goalsCfg(),
      types: await db.assessTypes(), prog: Object.fromEntries((await db.all('progress')).map(p => [p.id, p])), cS: await db.screenCfg(), cA: await db.analyticsCfg(), integPhases: (await db.get('settings', 'integPhases')) || {} };
  };

  // Everything past the four main columns lives here, collapsed.
  const detailPanels = (res, groups) => {
    const { cA, cS } = d, now = new Date(), P = (title, ...k) => h('div', { class: 'panel' }, h('h2', {}, title), ...k);
    let src = buildSources({ assessments: d.assessments, rows: d.rows, subject: S.subj, skipTypes: new Set(d.types.filter(t => !t.countsTowardMastery).map(t => t.id)) });
    if (S.diff) src = src.filter(s => s.difficulty === S.diff);
    const target = ((d.subs.find(x => x.id === S.subj) || {}).targetDate) || '';
    const vel = velocity(src, cS.strongFrom, target, now), con = consistency(src), cal = calibration(src), ret = retentionPairs(res.use, groups, cA), rs = retentionSummary(ret), er = errorShare(src, d.cats);
    const out = [];
    out.push(P('Score trend', src.length ? [trendChart(src, cS), h('div', { class: 'mut' }, `One point per assessment, scored over its counted rows. The line joins first attempts. Dashed lines mark your Weak (${cS.weakBelow}%) and Strong (${cS.strongFrom}%) cut-offs. ${src.length} result(s).`)] : h('div', { class: 'mut' }, 'No assessment results yet. Rate does not produce a score, so nothing is charted until you log one.')));
    // body is built lazily: with too few results the figures do not exist yet.
    const card = (title, r, body, how) => h('div', { class: 'panel' }, h('h2', {}, title), r.ok ? body() : h('div', { class: 'mut' }, r.reason), note(how));
    out.push(h('div', { class: 'grid' },
      card('Velocity', vel, () => [h('div', { class: 'val' }, `${sgn(vel.per30)} points / 30 days`), h('div', { class: 'mut' }, `Last-3 average ${vel.current.toFixed(1)}%.`),
        h('div', { class: 'mut' }, vel.needed == null ? 'Set a target date for this subject in Syllabus to compare.' : vel.needed === 'passed' ? 'The target date has passed.' : `Needed for ${cS.strongFrom}% by ${target}: about ${vel.needed.toFixed(1)} points / 30 days.`)],
        'Slope of first-attempt assessment scores over time, per 30 days. Needed = (Strong cut-off minus your last-3 average) spread over the days left. Both assume a straight line.'),
      card('Consistency', con, () => [h('div', { class: 'val' }, `± ${con.sd.toFixed(1)} points`), h('div', { class: 'mut' }, `Last ${con.n} first attempts: mean ${con.mean.toFixed(1)}%, ${con.min.toFixed(1)}–${con.max.toFixed(1)}%.`)],
        'Standard deviation of your last 5 first-attempt assessment scores (3 needed). Some spread is expected: assessments differ in difficulty.'),
      card('Confidence vs result', cal, () => [h('div', { class: 'val' }, `${sgn(cal.mean)} points`), h('div', { class: 'mut' }, cal.mean >= 0 ? 'You scored at or above your expectation.' : 'You scored below your expectation.'),
        h('table', {}, h('tr', {}, ['Assessment', 'Expected', 'Actual', 'Gap'].map(x => h('th', {}, x))), cal.list.slice(-5).map(x => h('tr', {}, h('td', {}, x.name), h('td', {}, fmt(x.expected)), h('td', {}, fmt(x.score)), h('td', {}, sgn(x.gap)))))],
        'Actual minus the expected score you typed before checking answers, first attempts only. Positive means better than expected. Needs 3.')));
    out.push(P('Retention', rs.n ? [h('div', {}, `${rs.n} subtopic(s) retested at least ${cA.retentionDays} days later: ${rs.improved} improved, ${rs.declined} declined, average ${sgn(rs.mean)} points.`),
      h('div', { style: 'overflow-x:auto' }, h('table', {}, h('tr', {}, ['Subtopic', 'Earlier', 'Later', 'Gap (days)', 'Change', 'Later attempt'].map(x => h('th', {}, x))),
        ret.sort((a, b) => a.change - b.change).map(p => h('tr', {}, h('td', {}, p.g.group.name), h('td', {}, `${fmt(p.before)} (${p.earlier.total})`), h('td', {}, `${fmt(p.after)} (${p.later.total})`), h('td', {}, p.gap), h('td', {}, sgn(p.change)), h('td', {}, p.later.attempt)))))]
      : h('div', { class: 'mut' }, `No subtopic has two results at least ${cA.retentionDays} days apart with ${cA.retentionMinQ}+ questions each yet.`),
      note(`Each subtopic's latest result against its most recent earlier result at least ${cA.retentionDays} days before it, both with ${cA.retentionMinQ}+ questions. A repeat attempt can look better because you practised the same questions, so the attempt type is shown. Biggest declines first.`)));
    out.push(P('Mistake categories', er.rows.length ? [h('div', { class: 'mut' }, `${er.categorized} labelled mistake(s) across ${er.n} assessment(s), covering ${Math.round(100 * er.categorized / Math.max(1, er.missed))}% of ${er.missed} wrong or blank answers.`),
      ...er.rows.map(r => h('div', { style: 'margin:4px 0' }, `${r.name}: ${r.count} (${r.share.toFixed(0)}%)`, h('div', { class: 'bar' }, h('i', { style: `width:${r.share}%` }))))]
      : h('div', { class: 'mut' }, 'No mistakes labelled yet. Add counts when logging an assessment.'),
      note('Sums the mistake counts you entered per assessment. They are per assessment, so they cannot be split by subtopic.')));
    const tname = id => id ? ((d.types.find(t => t.id === id) || {}).name || '(removed type)') : '(none)';
    const bt = (title, rows, key) => h('div', { class: 'panel' }, h('h2', {}, title),
      rows.length ? h('table', {}, h('tr', {}, [key, 'Assessments', 'Questions', 'Score', 'Accuracy', 'First attempts'].map(x => h('th', {}, x))),
        rows.map(r => h('tr', {}, h('td', {}, r.label), h('td', {}, r.n), h('td', {}, r.Q), h('td', {}, fmt(r.score)), h('td', {}, fmt(r.accuracy)), h('td', {}, fmt(r.first))))) : h('div', { class: 'mut' }, 'No assessment results yet.'));
    out.push(bt('By assessment type', bucket(res.use, i => i.typeId).map(r => ({ ...r, label: tname(r.key) })), 'Type'),
      bt('By difficulty (your rating)', bucket(res.use, i => i.difficulty || 'Unrated').map(r => ({ ...r, label: r.key })), 'Difficulty'));
    return out;
  };

  const denseTable = (res, cA, cS, now) => {
    const wrap = h('div', { style: 'overflow-x:auto' }), tbl = h('table', {}, h('tr', {}, ['Subtopic', 'Status', 'Weighted score', 'Questions', 'Sources', 'Raw score', 'Accuracy', 'Unanswered', 'First attempts', `Last ${cA.recentDays} days`, 'Last evidence', 'Next action'].map(x => h('th', {}, x))));
    let last = null;
    for (const p of res.per) {
      if (p.g.topic.id !== last) { last = p.g.topic.id; tbl.append(h('tr', { class: 'tr-topic' }, h('td', { colspan: 12 }, p.g.topic.name))); }
      const tk = p.g.files.filter(f => d.prog[f.id] && d.prog[f.id].done).length;
      tbl.append(h('tr', {}, h('td', {}, p.g.group.name), h('td', {}, pill(p.status, p.sub)), h('td', {}, fmt(p.S)), h('td', {}, p.Q || '–'), h('td', {}, p.A || '–'), h('td', {}, fmt(p.raw)), h('td', {}, fmt(p.accuracy)),
        h('td', {}, fmt(p.unansweredRate)), h('td', {}, fmt(p.firstAcc)), h('td', {}, p.recentQ ? `${fmt(p.recent)} (${p.recentQ})` : '–'), h('td', {}, p.lastDate || '–'), h('td', {}, nextAction(p, cA, cS, now, tk))));
    }
    wrap.append(tbl);
    return wrap;
  };

  const draw = () => {
    root.replaceChildren();
    const now = new Date(), { cA, cS, prog } = d, groups = screenGroups(d.nodes, S.subj);
    const skip = new Set(d.types.filter(t => !t.countsTowardMastery).map(t => t.id)), ev = buildEvidence({ ...d, skipTypes: skip }), res = analyze({ groups, items: ev.items, excluded: ev.excluded, cA, cS, now, difficulty: S.diff });
    // A leaf shows its own rating, ticks and a status from that rating only. Assessment rows are stored on the
    // subtopic, so a leaf never gets test evidence of its own.
    const W = Number(cA.selfWeight) > 0 ? Number(cA.selfWeight) : 3;
    const leafData = p => p.g.files.map(f => {
      const pr = prog[f.id] || {}, v = Number(pr.self), has = Number.isInteger(v) && v >= 1 && v <= 10;
      const item = has ? { groupId: f.id, source: 'self:' + f.id, kind: 'self', date: String(pr.updatedAt || '').slice(0, 10) || null, attempt: 'first', correct: W * v / 10, total: W, unanswered: 0, difficulty: '', typeId: '', rating: v } : null;
      const st = item ? statsFor([item], cA, cS, now) : null;
      return { node: f, self: has ? v : null, done: !!(pr.done), status: st ? st.status : 'Too little evidence', sub: st ? st.sub : 'Not started' };
    });
    const sel = h('select', { 'aria-label': 'Difficulty filter' }, [['', 'All difficulties'], ['Easy', 'Easy only'], ['Medium', 'Medium only'], ['Hard', 'Hard only']].map(([v, l]) => h('option', { value: v, selected: v === S.diff }, l)));
    sel.addEventListener('change', () => { S.diff = sel.value; draw(); });
    root.append(h('div', { class: 'tabs' }, SUBJECTS.map(id => h('button', { class: id === S.subj ? 'on' : '', onclick: () => { S.subj = id; setSubj(id); draw(); } }, id))),
      h('div', { class: 'hrow1' }, h('h1', { style: 'margin:0' }, 'Analytics: ' + S.subj), h('div', { class: 'tool', style: 'margin:0 0 0 auto' }, sel)));
    root.append(h('p', { class: 'mut' }, 'This panel counts every result you log, CPALE and INTEG together. The Track field keeps where each row came from.'));
    if (!groups.length) { root.append(h('p', { class: 'mut' }, 'This subject has no subtopics yet. Add them in Syllabus first.')); return; }
    if (S.diff) root.append(h('p', { class: 'mut' }, `Showing assessments rated ${S.diff} only, so uncovered subtopics fall back to their self-rating.`));

    // 1. The one answer: where you stand and what to do first.
    const c = res.counts, cov = progress(groups.flatMap(g => g.files), id => !!(prog[id] && prog[id].done));
    const weak = res.per.filter(p => p.status === 'Weak').sort((a, b) => a.S - b.S);
    const weakLeaves = [];
    for (const p of res.per) for (const l of leafData(p)) if (l.status === 'Weak') weakLeaves.push({ ...l, group: p.g.group.name });
    const startItems = [
      ...weak.slice(0, 3).map(p => `${p.g.group.name} (${fmt(p.S)})`),
      ...weakLeaves.slice(0, 3).map(l => `${l.node.name} (${l.group}, ${l.self}/10)`)
    ];
    const moreStart = [
      weak.length > 3 ? `${weak.length - 3} more weak subtopic${weak.length - 3 === 1 ? '' : 's'}` : '',
      weakLeaves.length > 3 ? `${weakLeaves.length - 3} more weak ${weakLeaves.length - 3 === 1 ? 'leaf' : 'leaves'}` : ''
    ].filter(Boolean).join(', ');
    const started = res.total - c.notStarted;
    const lead = !started ? 'Nothing rated or measured yet'
      : !weak.length && !weakLeaves.length ? 'Nothing is weak right now'
        : `${weak.length} weak subtopic${weak.length === 1 ? '' : 's'} and ${weakLeaves.length} weak ${weakLeaves.length === 1 ? 'leaf' : 'leaves'} need attention`;
    root.append(h('section', { class: 'panel' },
      h('div', { class: 'hrow1', style: 'margin:0 0 4px' }, h('h2', { style: 'margin:0' }, lead),
        h('span', { class: 'mut', style: 'margin-left:auto' }, `${res.total} subtopics`)),
      startItems.length ? h('div', { class: 'mut' }, 'Start with: ' + startItems.join(', ') + (moreStart ? `, and ${moreStart}` : ''))
        : h('div', { class: 'mut' }, started ? 'Keep results fresh with a retest when something has gone quiet.' : 'Open Rate and rate a few subtopics, or log an assessment result.'),
      h('div', { class: 'bar', style: 'display:flex;height:14px;margin-top:12px;background:#ece9f2' }, ['Mastered', 'Developing', 'Weak', 'Too little evidence'].map(k => h('div', { style: `width:${res.total ? 100 * c[k] / res.total : 0}%;background:${COL[k]};height:100%`, title: `${k}: ${c[k]}` }))),
      h('section', { class: 'kpis', style: 'margin-top:12px' },
        big(c.Weak, 'Weak', '#b43a4a'), big(c.Developing, 'Developing', '#8b4721'), big(c.Mastered, 'Mastered', '#14634b'), big(c['Too little evidence'], 'Not confirmed')),
      h('div', { class: 'mut', style: 'margin-top:8px' },
        `Not confirmed = ${c.notStarted} unrated · ${c.selfRated} rated only by you · ${c.tentative} too few questions · ${c.strongSoFar} strong but thin. `,
        `Coverage, shown separately: ${cov.done} of ${cov.total} notes files ticked.`),
      note(`Subtopic score = weighted correct / weighted questions from assessment results (repeat attempts ×${cA.repeatFactor}, fading to half every ${cA.halfLifeDays} days), blended with your 1–10 self-rating, which counts as ${cA.selfWeight} questions worth. Weak: under ${cS.weakBelow}%. Developing: ${cS.weakBelow}% to under ${cS.strongFrom}%. Mastered: ${cS.strongFrom}%+ with ${cA.masteryQ}+ measured questions from ${cA.masteryA}+ assessments; a self-rating alone never reaches Mastered. Quiz scores from older Rate versions are not used.`)));

    // Overall mastery: the CPALE blended score and the INTEG tracker together. Topics are matched by name.
    const itopics = integTopics(d.nodes, prog, S.subj, phasesFor(d.integPhases, S.subj), localISO());
    if (itopics.length) {
      const scored = res.per.filter(p => p.S != null), cpaleAvg = scored.length ? scored.reduce((a, p) => a + p.S, 0) / scored.length : null, integAvg = subjectMastery(itopics);
      const both = [cpaleAvg, integAvg].filter(x => x != null), overallAvg = both.length ? both.reduce((a, b) => a + b, 0) / both.length : null;
      const mt = matchTopics(res.per.map(p => ({ name: p.g.group.name, S: p.S, files: p.g.files })), itopics);
      root.append(h('section', { class: 'panel', style: 'margin-top:12px' },
        h('h2', {}, 'Overall mastery · CPALE + INTEG'),
        h('section', { class: 'kpis' }, big(fmt(overallAvg), 'Overall'), big(fmt(cpaleAvg), 'CPALE score'), big(fmt(integAvg), 'INTEG tracker')),
        mt.rows.length ? h('div', { style: 'overflow-x:auto;margin-top:8px' }, h('table', { class: 'ana' }, h('tr', {}, ['Topic', 'CPALE score', 'INTEG tracker', 'Combined'].map(x => h('th', {}, x))),
          mt.rows.map(r => h('tr', {}, h('td', {}, r.name), h('td', {}, fmt(r.cpale)), h('td', {}, fmt(r.integ)), h('td', {}, fmt(r.combined)))))) : h('div', { class: 'mut', style: 'margin-top:8px' }, 'No INTEG topic shares a name with a CPALE subtopic yet.'),
        mt.unmatched.length ? h('div', { class: 'mut', style: 'margin-top:6px' }, `${mt.unmatched.length} INTEG topic(s) with no CPALE match, counted in the INTEG figure only: ${mt.unmatched.slice(0, 4).map(t => t.name).join(', ')}${mt.unmatched.length > 4 ? ', …' : ''}`) : null,
        note('INTEG tracker = average weighted-phase score of your INTEG topics for this subject (phases and weights from the Tracker). CPALE score = average blended subtopic score above. Overall = the average of the two. Topics are matched by name, ignoring numbering and punctuation; a matched topic\'s combined figure is the average of its CPALE and INTEG scores. Rename a topic in either place to line them up.')));
    }

    // 2. Four columns: what, how sure, how much evidence, what to do.
    const tbl = h('table', { class: 'ana' }, h('tr', {}, ['Subtopic', 'Status', 'Score', 'Evidence', 'Do next'].map(x => h('th', {}, x))));
    let last = null;
    for (const p of res.per) {
      if (p.g.topic.id !== last) { last = p.g.topic.id; tbl.append(h('tr', { class: 'tr-topic' }, h('td', { colspan: 5 }, p.g.topic.name))); }
      const tk = p.g.files.filter(f => prog[f.id] && prog[f.id].done).length;
      const key = p.g.group.id, open = S.open.has(key), ls = leafData(p), gd = depthOf(d.nodes, key);
      const toggle = h('button', {
        class: 'leaf-toggle', 'data-key': key, 'aria-expanded': String(open),
        'aria-label': (open ? 'Hide' : 'Show') + ' subtopics inside ' + p.g.group.name,
        onclick: e => {
          const on = !S.open.has(key);
          if (on) S.open.add(key); else S.open.delete(key);
          e.currentTarget.setAttribute('aria-expanded', String(on));
          e.currentTarget.textContent = on ? '▾' : '▸';
          for (const tr of tbl.querySelectorAll('tr.leafrow')) if (tr.getAttribute('data-parent') === key) tr.hidden = !on;
        } }, open ? '▾' : '▸');
      tbl.append(h('tr', {}, h('td', {}, toggle, h('span', {}, p.g.group.name)), h('td', {}, pill(p.status, p.sub)), h('td', {}, fmt(p.S)),
        h('td', { class: 'mut' }, p.Q ? `${p.Q} q` : p.self != null ? `self ${+Number(p.self).toFixed(2)}/10` : 'none'),
        h('td', { class: 'mut' }, nextAction(p, cA, cS, now, tk))));
      tbl.append(h('tr', { class: 'leafrow', 'data-parent': key, hidden: !open },
        h('td', { colspan: 5 }, h('div', { class: 'leaflist' }, ls.length ? ls.map(l => h('div', { class: 'leafitem' },
          h('span', { class: 'leafname', style: `padding-left:${Math.max(0, depthOf(d.nodes, l.node.id) - gd - 1) * 14}px` }, l.node.name),
          h('span', { class: 'mut' }, l.self != null ? `self ${l.self}/10` : 'unrated'),
          h('span', { class: 'mut' }, l.done ? 'notes ticked' : 'notes not ticked'),
          pill(l.status, l.sub))) : h('span', { class: 'mut' }, 'No leaf rows inside this subtopic.')))));
    }
    root.append(h('section', { class: 'panel', style: 'margin-top:12px' }, h('h2', {}, 'Every subtopic'), h('div', { style: 'overflow-x:auto' }, tbl)));

    // 3. The internals, folded away.
    root.append(h('details', { class: 'more', style: 'margin-top:12px' },
      h('summary', {}, 'All the numbers behind these scores'),
      h('div', { style: 'margin-top:8px' }, h('div', { class: 'panel' }, denseTable(res, cA, cS, now)),
        note('Raw score = correct / total across all results. Accuracy = correct / (total − unanswered), from assessments only. First attempts = raw score of first attempts. Question counts are shown so you can judge how much each figure rests on.'))));

    const liveSess = d.sessions.filter(s => !s.removedAt), nowISO = localISO();
    const daysAgo = n => { const x = new Date(); x.setDate(x.getDate() - n); return localISO(x); };
    const totalMin = from => liveSess.filter(s => s.date >= from && s.date <= nowISO).reduce((a, s) => a + s.minutes, 0);
    const bySubj = from => { const m = {}; for (const s of liveSess) if (s.date >= from && s.date <= nowISO) m[s.subject] = (m[s.subject] || 0) + s.minutes; return m; };
    const goal = d.goals || {};
    root.append(h('details', { class: 'more', style: 'margin-top:8px' },
      h('summary', {}, 'Study time'),
      h('div', { class: 'panel', style: 'margin-top:8px' }, h('h2', {}, 'Hours logged'),
        h('div', {}, `${(totalMin(daysAgo(6)) / 60).toFixed(1)} h in the last 7 days · ${(totalMin(daysAgo(29)) / 60).toFixed(1)} h in 30 · ${liveSess.length} session(s) total.`),
        h('table', {}, h('tr', {}, ['Subject', 'Last 7 days', 'Last 30 days', 'Weekly goal'].map(x => h('th', {}, x))),
          SUBJECTS.map(s => h('tr', {}, h('td', {}, s), h('td', {}, (bySubj(daysAgo(6))[s] || 0) + ' min'), h('td', {}, (bySubj(daysAgo(29))[s] || 0) + ' min'), h('td', {}, goal[s] ? goal[s] + ' min' : '–')))),
        h('div', { class: 'mut', style: 'margin-top:6px' }, 'Minutes come from the Study page log. Weekly goals are set in Settings.'))));

    root.append(h('details', { class: 'more', style: 'margin-top:8px' },
      h('summary', {}, 'Trends, retention and mistakes'),
      h('div', { class: 'grid', style: 'margin-top:8px' }, ...detailPanels(res, groups))));
  };
  try { await load(); draw(); } catch (e) { report(e, 'analytics'); }
}
