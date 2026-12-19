// Pure week planner (no DOM, no IndexedDB). 0.46.0
//
// A day is laid out in clock time, not just minutes:
//   study window (e.g. 10:00 to 19:00)
//     minus every class, with a buffer before it and a short gap after it
//     minus everything after the last class of the day (you do not study after class)
//     minus lunch
//   = free segments.
// Segments are filled in this order: due reviews, a study block, the CPALE slice, more study blocks.
// A study block is one subject. The subject comes from, in order:
//   1. the class that starts soon after the block (prepare),
//   2. a subject not studied for `coverageDays` days (every subject gets touched),
//   3. the usual need ranking (class today / yesterday / tomorrow, assessments, weakest).
import { addDays, weekdayOf, resolveIntegEnd, toMin, toHHMM, daysBetween } from './planner.js';
import { rankSubjectNeed, topicShares } from './plan-rules.js';

const SNAP = 15;
export const up = n => Math.ceil(n / SNAP - 1e-9) * SNAP;
export const down = n => Math.floor(n / SNAP + 1e-9) * SNAP;
const subtract = (segs, a, b) => segs.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]].filter(([p, q]) => q > p)));
const sum = segs => segs.reduce((a, [x, y]) => a + (y - x), 0);

export function classSlots(date, classes = [], term = null) {
  if (term && ((term.start && date < term.start) || (term.end && date > term.end))) return [];
  const dow = weekdayOf(date);
  return (classes || []).filter(c => Number(c.day) === dow)
    .map(c => ({ id: c.id || '', subject: c.subject || '', name: c.name || c.subject || 'Class', room: c.room || '', start: toMin(c.start), end: toMin(c.end) }))
    .filter(c => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start).sort((a, b) => a.start - b.start);
}

// INTEG study runs from the term start. Before it, and after INTEG ends, the day is CPALE only.
export function phaseOn(date, cfg, term = null) {
  if (term && term.start && date < term.start) return 'cpale';
  const end = resolveIntegEnd({ cfg });
  return !end || date <= end ? 'integ' : 'cpale';
}

// Minutes you can really use in these segments once a break is taken inside each long stretch.
const usable = (segs, cfg) => segs.reduce((a, [x, y]) => a + (y - x) - (Math.ceil((y - x) / cfg.maxBlockMin) - 1) * cfg.breakMin, 0);

export function dayCapacity({ date, cfg, classes = [], term = null, fixed = [], nowMin = null }) {
  const dow = weekdayOf(date), win = cfg.windows[dow], cl = classSlots(date, classes, term);
  if (!win || !win.on) return { date, dow, win, classes: cl, segments: [], freeMin: 0, usableMin: 0, off: true };
  const ws = toMin(win.start), we = toMin(win.end);
  let segs = [[up(ws), down(we)]];
  for (const c of cl) segs = subtract(segs, c.start - cfg.bufferMin, c.end + cfg.afterClassMin);
  if (cfg.noStudyAfterClass && cl.length) {
    const last = Math.max(...cl.map(c => c.end));
    segs = segs.map(([x, y]) => [x, Math.min(y, last)]).filter(([x, y]) => y > x);
  }
  if (cfg.lunchMin > 0 && we - ws >= 300) { const ls = toMin(cfg.lunchStart); segs = subtract(segs, ls, ls + cfg.lunchMin); }
  for (const f of fixed) segs = subtract(segs, f.start - cfg.breakMin, f.end + cfg.breakMin);
  if (nowMin != null) segs = subtract(segs, 0, up(nowMin));
  segs = segs.map(([x, y]) => [up(x), down(y)]).filter(([x, y]) => y - x >= cfg.minBlockMin);
  return { date, dow, win, classes: cl, segments: segs, freeMin: sum(segs), usableMin: Math.max(0, down(usable(segs, cfg))) };
}

// Put tasks one after another into the segments. A long task is cut at maxBlock with a break; a task that
// reaches the end of a segment carries on in the next. Returns the pieces and the minutes that did not fit.
function place(segments, tasks, cfg) {
  const segs = segments.map(([s, e]) => ({ s, e, cur: s, placed: false }));
  const pieces = [], over = tasks.map(() => 0);
  let si = 0;
  tasks.forEach((t, ti) => {
    let need = t.minutes;
    while (need >= SNAP && si < segs.length) {
      const sg = segs[si], start = sg.cur + (sg.placed ? cfg.breakMin : 0), room = down(sg.e - start);
      if (room < cfg.minBlockMin) { si++; continue; }
      const len = Math.min(down(need), room, cfg.maxBlockMin);
      pieces.push({ task: ti, kind: t.kind, start, end: start + len, minutes: len });
      sg.cur = start + len; sg.placed = true; need -= len;
      if (sg.e - sg.cur < cfg.minBlockMin) si++;
    }
    over[ti] = Math.max(0, need);
  });
  return { pieces, over };
}

// Reviews and the CPALE slice keep their length. If anything does not fit (breaks take room), the study
// blocks give up the missing time, last block first.
function placeFitted(segments, tasks, cfg) {
  let t = tasks.map(x => ({ ...x }));
  let r = place(segments, t, cfg);
  for (let i = 0; i < 8; i++) {
    let missing = r.over.reduce((a, o) => a + o, 0);
    if (missing <= 0) break;
    const before = t.reduce((a, x) => a + x.minutes, 0);
    for (let k = t.length - 1; k >= 0 && missing > 0; k--) {
      if (t[k].kind !== 'study') continue;
      const cut = Math.min(t[k].minutes, up(missing));
      t[k].minutes = down(t[k].minutes - cut); missing -= cut;
    }
    t = t.filter(x => x.kind !== 'study' || x.minutes >= cfg.minBlockMin);
    if (t.reduce((a, x) => a + x.minutes, 0) === before) break;
    r = place(segments, t, cfg);
  }
  return r;
}

// Spread a stream of CPALE items (study topics, then spaced reviews) over the CPALE pieces, in time order.
function fillItems(pieces, items) {
  const out = [];
  let pi = 0, at = pieces.length ? pieces[0].start : 0;
  for (const it of items) {
    let need = it.minutes;
    while (need > 0 && pi < pieces.length) {
      const p = pieces[pi], room = p.end - at;
      if (room <= 0) { pi++; if (pieces[pi]) at = pieces[pi].start; continue; }
      const len = Math.min(need, room);
      out.push({ ...it, start: at, end: at + len, minutes: len });
      at += len; need -= len;
    }
  }
  return out;
}

export function planWeek({ dates, cfg, classes = [], term = null, integ = {}, buildCpale = null, fixed = {}, today = '', nowMin = null }) {
  const first = dates[0], last = dates[dates.length - 1];
  const subjects = integ.subjects || [], topicsBySubject = integ.topicsBySubject || {}, mastery = integ.mastery || {}, assessments = integ.assessments || [];
  const caps = dates.map(date => dayCapacity({ date, cfg, classes, term, fixed: fixed[date] || [], nowMin: date === today ? nowMin : null }));
  const phases = dates.map(date => phaseOn(date, cfg, term));
  const cpaleMin = {};
  caps.forEach((c, i) => {
    const f = c.usableMin;
    cpaleMin[c.date] = phases[i] === 'cpale' ? f : (f >= cfg.cpaleMinFree && cfg.cpaleFloor > 0 ? Math.min(down(cfg.cpaleFloor * 60), f) : 0);
  });
  // About how many study blocks each day will hold. Used to know when a subject can no longer wait.
  const pieceEst = {};
  caps.forEach((c, i) => {
    const S = phases[i] === 'integ' ? Math.max(0, c.usableMin - (cpaleMin[c.date] || 0)) : 0;
    pieceEst[c.date] = S < cfg.minBlockMin ? 0 : Math.min(3, Math.ceil(S / cfg.maxBlockMin));
  });
  const cpaleBy = new Map(((buildCpale && buildCpale(cpaleMin)) || []).map(x => [x.date, x]));

  const usedTopics = new Set(integ.usedTopics || []);
  const follow = { ...(integ.lastStudied || {}) }, lastTouch = { ...(integ.lastStudied || {}) };
  const reviewUsed = new Set(), warnings = [], days = [];
  const per = Math.max(15, up(Number(cfg.reviewMinutes) || 30));
  const hasOpen = s => (topicsBySubject[s] || []).some(t => t.status !== 'done' && !usedTopics.has(t.id));

  dates.forEach((date, i) => {
    const cap = caps[i], phase = phases[i], blocks = [], notes = [];
    const day = { date, phase, win: cap.win, classes: cap.classes, segments: cap.segments, freeMin: cap.freeMin, blocks, notes };
    days.push(day);
    if (cap.off) { notes.push(weekdayOf(date) === 0 ? 'Sunday is off.' : 'No study window this day.'); return; }
    if (!cap.segments.length) { notes.push('No free time after classes in your study window.'); return; }
    const C = cpaleMin[date] || 0;
    const tasks = [], recalls = [];
    let S = 0;
    if (phase === 'integ') {
      const integFree = Math.max(0, cap.usableMin - C);
      const eligible = (integ.recalls || []).filter(r => r && r.due && r.due <= date && !reviewUsed.has(r.topicId || r.id))
        .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0) || String(a.due).localeCompare(String(b.due)));
      const capN = Math.max(integFree >= per ? 1 : 0, Math.floor(integFree * 0.5 / per));
      recalls.push(...eligible.slice(0, capN));
      const R = recalls.length * per;
      S = Math.max(0, down(integFree - R));
      const n = S < cfg.minBlockMin ? 0 : Math.min(3, Math.max(1, Math.ceil(S / cfg.maxBlockMin)));
      const sizes = n ? Array.from({ length: n }, (_, k) => down(S / n) + (k === 0 ? S - down(S / n) * n : 0)).map(down) : [];
      if (R) tasks.push({ kind: 'review', minutes: R });
      if (n) tasks.push({ kind: 'study', minutes: sizes[0] });
      if (C) tasks.push({ kind: 'cpale', minutes: C });
      for (let k = 1; k < n; k++) tasks.push({ kind: 'study', minutes: sizes[k] });
    } else if (C) tasks.push({ kind: 'cpale', minutes: C });
    if (!tasks.length) { notes.push('Nothing to plan for this day.'); return; }

    // A study block shorter than minStudyMin is not worth switching subject for. Its time stays free.
    const pieces = placeFitted(cap.segments, tasks, cfg).pieces.filter(x => x.kind !== 'study' || x.minutes >= cfg.minStudyMin);

    // ---- reviews: hand the due topics to the review pieces in order
    let ri = 0;
    for (const p of pieces.filter(x => x.kind === 'review')) {
      const k = Math.floor(p.minutes / per), mine = recalls.slice(ri, ri + k); ri += k;
      if (!mine.length) continue;
      mine.forEach(r => reviewUsed.add(r.topicId || r.id));
      blocks.push({ id: `${date}:${toHHMM(p.start)}:review`, date, kind: 'review', start: p.start, end: p.start + mine.length * per, minutes: mine.length * per,
        subject: 'Reviews', recalls: mine.map(r => ({ id: r.topicId || r.id, name: r.name || 'Review', subject: r.subject || '', minutes: per, due: r.due, status: r.status })) });
    }

    // ---- study pieces: choose a subject for each
    const study = pieces.filter(x => x.kind === 'study').map(p => ({ ...p, subject: '', reason: '' }));
    if (study.length) {
      const rank = rankSubjectNeed({ date, subjects, topicsBySubject: Object.fromEntries(subjects.map(s => [s, (topicsBySubject[s] || []).filter(t => !usedTopics.has(t.id))])), mastery, classes, term, assessments, lastStudied: follow });
      const used = new Set();
      // Prepare for a class with the longest free block in the three hours before it.
      for (const c of cap.classes) {
        if (!subjects.includes(c.subject) || !hasOpen(c.subject) || used.has(c.subject)) continue;
        const near = study.filter(p => !p.subject && p.end <= c.start && c.start - p.end <= 180).sort((x, y) => y.minutes - x.minutes || y.end - x.end)[0];
        if (near) { near.subject = c.subject; near.reason = 'prepare for class'; used.add(c.subject); }
      }
      // Every subject must be touched within `coverageDays`. A subject is forced in when the study blocks left
      // before its deadline are no more than the subjects that still need one (earliest deadline first).
      const gap = s => (lastTouch[s] ? daysBetween(lastTouch[s], date) : daysBetween(first, date));
      const pend = subjects.filter(x => hasOpen(x) && !used.has(x)).map(x => ({ s: x, dl: addDays(lastTouch[x] || first, cfg.coverageDays) }))
        .filter(x => x.dl <= last).sort((a, b) => a.dl.localeCompare(b.dl) || gap(b.s) - gap(a.s));
      const todayLeft = study.filter(p => !p.subject).length;
      const forced = pend.filter(x => {
        if (x.dl <= date) return true;   // already at or past the deadline
        let avail = todayLeft;
        for (let k = 1; addDays(date, k) <= x.dl; k++) avail += pieceEst[addDays(date, k)] || 0;
        return pend.filter(y => y.dl <= x.dl).length >= avail;
      }).map(x => x.s);
      for (const p of study) if (!p.subject && forced.length) { const f = forced.shift(); p.subject = f; p.reason = `not studied for ${Math.max(1, gap(f))} days`; used.add(f); }
      for (const p of study) if (!p.subject) {
        const c = rank.find(x => !used.has(x.subject) && hasOpen(x.subject)) || rank.find(x => hasOpen(x.subject));
        if (c) { p.subject = c.subject; p.reason = c.reason; used.add(c.subject); }
      }
      for (const p of study) {
        if (!p.subject) { notes.push('No open INTEG topic for a study block. Add topics in the INTEG Tracker.'); continue; }
        const open = (topicsBySubject[p.subject] || []).filter(t => t.status !== 'done' && !usedTopics.has(t.id));
        const count = Math.max(1, Math.min(6, Math.round(p.minutes / Math.max(10, Number(cfg.topicMinutes) || 30))));
        const picked = (typeof integ.pick === 'function' ? integ.pick(open, count, usedTopics) : open).slice(0, count);
        const shares = picked.length ? topicShares(p.minutes, picked.length) : [];
        picked.forEach(t => usedTopics.add(t.id));
        blocks.push({ id: `${date}:${toHHMM(p.start)}:study`, date, kind: 'study', start: p.start, end: p.end, minutes: p.minutes, subject: p.subject, reason: p.reason,
          topics: picked.map((t, k) => ({ id: t.id, name: t.name || String(t.id), minutes: shares[k] })) });
        follow[p.subject] = date; lastTouch[p.subject] = date;
      }
    }

    // ---- CPALE: its items and spaced reviews fill the CPALE pieces
    const cp = cpaleBy.get(date);
    const cpPieces = pieces.filter(x => x.kind === 'cpale');
    if (cp && cpPieces.length) {
      const stream = [...(cp.items || []).map(x => ({ ...x, kind: 'study' })), ...(cp.reviews || []).map(x => ({ ...x, kind: 'review', label: 'Spaced review' }))];
      for (const b of fillItems(cpPieces, stream)) blocks.push({ id: `${date}:${toHHMM(b.start)}:cpale:${b.gid || b.id || b.name}`, date, kind: 'cpale', start: b.start, end: b.end, minutes: b.minutes, subject: b.subject, item: b });
    } else if (cpPieces.length) notes.push('CPALE has nothing to plan yet. Set topics up in CPALE Topics.');
    blocks.sort((a, b) => a.start - b.start);
  });

  repairCoverage({ days, cfg, subjects, topicsBySubject, lastTouch0: integ.lastStudied || {}, first, last, usedTopics, pick: integ.pick, warnings });
  return { days, warnings };
}

// Every subject with an open topic must be touched at least once in any `coverageDays` days. If the usual
// rules left a gap, a block from the busiest subject is handed to the missing one.
function repairCoverage({ days, cfg, subjects, topicsBySubject, lastTouch0, first, last, usedTopics, pick, warnings }) {
  const blocksOf = s => days.flatMap(d => d.blocks).filter(b => b.kind === 'study' && b.subject === s && !b.locked).sort((a, b) => a.date.localeCompare(b.date));
  for (const s of subjects) {
    if (!(topicsBySubject[s] || []).some(t => t.status !== 'done')) continue;
    for (let guard = 0; guard < 4; guard++) {
      const touches = days.flatMap(d => d.blocks).filter(b => b.kind === 'study' && b.subject === s).map(b => b.date).sort();
      const points = [lastTouch0[s] || first, ...touches, addDays(last, 1)];
      let hole = null;
      for (let k = 1; k < points.length; k++) if (daysBetween(points[k - 1], points[k]) > cfg.coverageDays) { hole = [points[k - 1], points[k]]; break; }
      if (!hole || daysBetween(hole[0], last) < cfg.coverageDays) break;
      const mid = addDays(hole[0], Math.floor(Math.min(cfg.coverageDays, daysBetween(hole[0], hole[1])) / 2) + 1);
      const donors = subjects.filter(x => x !== s).map(x => ({ x, list: blocksOf(x) })).filter(o => o.list.length >= 2).sort((a, b) => b.list.length - a.list.length);
      let target = null;
      for (const o of donors) {
        const cand = o.list.filter(b => b.date > hole[0] && b.date < hole[1] && b.reason !== 'prepare for class').sort((a, b) => Math.abs(daysBetween(a.date, mid)) - Math.abs(daysBetween(b.date, mid)));
        if (cand.length) { target = cand[0]; break; }
      }
      if (!target) { warnings.push(`${s} may go ${cfg.coverageDays}+ days without a study block. Free more time or add a block.`); break; }
      for (const t of target.topics || []) usedTopics.delete(t.id);
      const open = (topicsBySubject[s] || []).filter(t => t.status !== 'done' && !usedTopics.has(t.id));
      const count = Math.max(1, Math.min(6, Math.round(target.minutes / Math.max(10, Number(cfg.topicMinutes) || 30))));
      const picked = (typeof pick === 'function' ? pick(open, count, usedTopics) : open).slice(0, count);
      const shares = picked.length ? topicShares(target.minutes, picked.length) : [];
      picked.forEach(t => usedTopics.add(t.id));
      target.subject = s; target.reason = `not studied for ${cfg.coverageDays}+ days`;
      target.topics = picked.map((t, k) => ({ id: t.id, name: t.name || String(t.id), minutes: shares[k] }));
    }
  }
}

// ---------------------------------------------------------------------------------------------------
// Saving and loading. The week plan is stored in the same two places as before, so the Calendar, the
// calendar export and the tracker keep working. Each item now also carries a start and end time.
// ---------------------------------------------------------------------------------------------------
export function blocksToItems(days, now = new Date().toISOString()) {
  const ip = [], plan = [];
  for (const day of days) for (const b of day.blocks) {
    const base = { date: day.date, done: false, manual: false, locked: false, start: toHHMM(b.start), end: toHHMM(b.end), minutes: b.minutes, createdAt: now };
    if (b.kind === 'study' && b.subject) ip.push({ ...base, id: `ip:${day.date}:${toHHMM(b.start)}`, subject: b.subject, kind: 'integ-plan', block: 'study', reason: b.reason || '', topics: b.topics, recalls: [] });
    else if (b.kind === 'review') ip.push({ ...base, id: `ip:${day.date}:${toHHMM(b.start)}`, subject: 'Reviews', kind: 'integ-plan', block: 'review', reason: 'spaced reviews', topics: [], recalls: b.recalls.map(r => ({ id: r.id, name: r.name, subject: r.subject })) });
    else if (b.kind === 'cpale') {
      const it = b.item;
      plan.push({ ...base, id: `p:${day.date}:${it.subject}:${it.gid || 'rv-' + it.id}:${toHHMM(b.start)}`, subject: it.subject, gid: it.gid || '', name: it.name, kind: it.kind === 'review' ? 'review' : 'study', label: it.label || '' });
    }
  }
  return { ip, plan };
}

export const isTimed = it => Number.isFinite(toMin(it && it.start)) && Number.isFinite(toMin(it && it.end));

// One list of things on the grid. CPALE items that touch in time on the same day are drawn as one block.
export function gridEntries(ipItems = [], planItems = []) {
  const out = [];
  for (const it of ipItems) {
    if (it.removedAt || !it.date) continue;
    out.push({ key: it.id, store: 'ip', kind: it.block === 'review' ? 'review' : 'study', date: it.date, start: toMin(it.start), end: toMin(it.end), timed: isTimed(it), subject: it.subject, done: !!it.done, locked: !!it.locked, manual: !!it.manual, items: [it] });
  }
  const cp = planItems.filter(p => !p.removedAt && p.date).sort((a, b) => a.date.localeCompare(b.date) || (toMin(a.start) || 0) - (toMin(b.start) || 0));
  for (const p of cp) {
    const e = { key: p.id, store: 'plan', kind: 'cpale', date: p.date, start: toMin(p.start), end: toMin(p.end), timed: isTimed(p), subject: p.subject, done: !!p.done, locked: !!p.locked, manual: !!p.manual, items: [p] };
    const prev = out[out.length - 1];
    if (e.timed && prev && prev.store === 'plan' && prev.timed && prev.date === e.date && e.start - prev.end <= 0 && prev.done === e.done && prev.locked === e.locked) {
      prev.end = Math.max(prev.end, e.end); prev.items.push(p); prev.key += '+' + p.id;
    } else out.push(e);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.start || 0) - (b.start || 0));
}

// Move or resize an entry. Returns the changed store items. Times snap to 15 minutes and stay inside the day.
export function moveEntry(entry, { date = entry.date, start = entry.start, end = entry.end } = {}) {
  const dur = entry.end - entry.start;
  start = Math.max(0, Math.min(1440 - SNAP, Math.round(start / SNAP) * SNAP));
  end = entry.store === 'plan' || entry.kind === 'review' ? start + dur : Math.max(start + SNAP, Math.min(1440, Math.round(end / SNAP) * SNAP));
  if (entry.store === 'plan') {   // a CPALE group keeps its shape and moves as one
    const delta = start - entry.start;
    return entry.items.map(it => ({ ...it, date, start: toHHMM(toMin(it.start) + delta), end: toHHMM(toMin(it.end) + delta) }));
  }
  const it = entry.items[0], minutes = end - start;
  const topics = (it.topics || []).length ? (() => { const sh = topicShares(minutes, it.topics.length); return it.topics.map((t, k) => ({ ...t, minutes: sh[k] })); })() : it.topics;
  return [{ ...it, date, start: toHHMM(start), end: toHHMM(end), minutes, topics }];
}

// Things that overlap on a day: two entries, or an entry and a class.
export function findConflicts(entries, classesByDate = {}) {
  const bad = new Set();
  const timed = entries.filter(e => e.timed);
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) if (timed[i].date === timed[j].date && timed[i].start < timed[j].end && timed[j].start < timed[i].end) { bad.add(timed[i].key); bad.add(timed[j].key); }
    for (const c of classesByDate[timed[i].date] || []) if (timed[i].start < c.end && c.start < timed[i].end) bad.add(timed[i].key);
  }
  return bad;
}

export const studyMinutes = entries => entries.filter(e => e.timed).reduce((a, e) => a + (e.end - e.start), 0);
