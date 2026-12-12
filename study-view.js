import { h, toast, report } from './ui.js';
import * as db from './db.js';
import { SUBJECTS, screenGroups, localISO } from './model.js';
import { STUDY_ACTIVITIES } from './planner.js';
import { getSubj, setSubj } from './views.js';
import { byTrack, trackOf, trackLabel, normTrack } from './track.js';
import { isDate } from './sprint2.js';

const param = key => { const m = location.hash.match(new RegExp('[?&]' + key + '=([^&]*)')); return m ? decodeURIComponent(m[1]) : ''; };
const duration = m => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
// Unique session id: two writes in the same millisecond must not overwrite each other.
const uid = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
// Kept outside the page so changing the heatmap month survives a trip to another page and back.
let heatMonth = new Date();

export async function studyPage(root) {
  let nodes, sessions, timer, removed = false, showAll = false, trackView = '';
  const initialSubject = SUBJECTS.includes(param('subj')) ? param('subj') : getSubj();
  const initialTrack = ['cpale', 'integ'].includes(param('track')) ? param('track') : 'cpale';
  const form = { date: localISO(), subject: initialSubject, track: initialTrack, minutes: '', activity: param('activity') || STUDY_ACTIVITIES[0], gid: param('gid'), note: param('note') || param('title') || '' };
  const load = async () => { nodes = await db.all('nodes'); sessions = await db.all('sessions'); timer = await db.get('settings', 'timer'); };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const nodeName = id => { const n = nodes.find(x => x.id === id); return n ? `${n.catalogId ? n.catalogId + ' · ' : ''}${n.name}` : ''; };
  const groups = () => screenGroups(nodes, form.subject);
  const assessmentLink = (subject, gid) => `#/assessments?new=1&subj=${encodeURIComponent(subject)}${gid ? `&gid=${encodeURIComponent(gid)}` : ''}`;
  const pick = (key, options, change, aria) => {
    const select = h('select', { 'aria-label': aria || key }, options.map(([value, label]) => h('option', { value, selected: value === form[key] }, label)));
    select.addEventListener('change', () => { form[key] = select.value; if (change) change(); });
    return select;
  };
  const bind = (key, type, options = {}) => {
    const input = h('input', { type, value: form[key], ...options });
    input.addEventListener('input', () => { form[key] = input.value; });
    return input;
  };
  const stop = () => run(async () => {
    const minutes = Math.max(1, Math.round((Date.now() - new Date(timer.startedAt)) / 60000));
    await db.put('sessions', { id: uid(), date: localISO(new Date(timer.startedAt)), subject: timer.subject, track: normTrack(timer.track), minutes, activity: timer.activity, gid: timer.gid || '', note: timer.note || 'Focus session', createdAt: new Date().toISOString(), removedAt: null });
    await db.del('settings', 'timer'); toast(`Logged ${minutes} min`);
  }, 'stop timer');
  const start = () => run(() => db.put('settings', { key: 'timer', startedAt: new Date().toISOString(), subject: form.subject, track: form.track, activity: form.activity, gid: form.gid, note: form.note.trim() }), 'start timer');
  const add = () => {
    if (!isDate(form.date)) { toast('Enter a real calendar date.', 'err'); return; }
    const minutes = Number(form.minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) { toast('Minutes must be a whole number from 1 to 1440.', 'err'); return; }
    run(() => db.put('sessions', { id: uid(), date: form.date, subject: form.subject, track: form.track, minutes, activity: form.activity, gid: form.gid, note: form.note.trim(), createdAt: new Date().toISOString(), removedAt: null }), 'log session');
  };

  const focus = () => {
    // A topic from another subject (or a stale deep link) must not ride along on the session.
    const gs = groups(); if (form.gid && !gs.some(g => g.group.id === form.gid)) form.gid = '';
    const clock = h('div', { class: 'planner-clock', role: 'timer', 'aria-label': 'Elapsed study time' }, '00:00');
    if (timer) {
      const tick = () => {
        const seconds = Math.max(0, Math.floor((Date.now() - new Date(timer.startedAt)) / 1000));
        clock.textContent = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
          .slice(seconds >= 3600 ? 0 : 1).map(n => String(n).padStart(2, '0')).join(':');
      };
      tick(); const interval = setInterval(() => clock.isConnected ? tick() : clearInterval(interval), 1000);
    }
    return h('section', { class: 'panel planner-study', 'aria-labelledby': 'focus-title' },
      h('div', { class: 'planner-timer' },
        h('div', {}, h('span', { class: 'planner-timer-state' }, timer ? 'SESSION IN PROGRESS' : 'READY TO STUDY'),
          h('h2', { id: 'focus-title' }, 'Focus mode'),
          h('p', {}, timer ? [trackLabel(timer.track), timer.subject, nodeName(timer.gid), timer.activity].filter(Boolean).join(' · ') : 'Choose what you are working on, then start the clock.')),
        h('div', { class: 'planner-timer-display' }, clock, h('span', {}, 'Elapsed time'), h('button', { onclick: timer ? stop : start }, timer ? 'Stop and save session' : 'Start focus session'))),
      h('div', { class: 'planner-fields study-setup' },
        h('label', {}, 'Track', pick('track', [['cpale', 'CPALE'], ['integ', 'INTEG']], null, 'Track')),
        h('label', {}, 'Subject', pick('subject', SUBJECTS.map(s => [s, s]), () => { form.gid = ''; setSubj(form.subject); draw(); }, 'Subject')),
        h('label', {}, 'Topic', pick('gid', [['', 'No topic selected'], ...gs.map(g => [g.group.id, `${g.group.catalogId ? g.group.catalogId + ' · ' : ''}${g.group.name}`])], null, 'Topic')),
        h('label', {}, 'What are you doing?', pick('activity', STUDY_ACTIVITIES.map(a => [a, a]), null, 'Activity')),
        h('label', {}, 'Session recap', bind('note', 'text', { placeholder: 'What did you cover?' }))),
      h('p', { class: 'mut' }, 'A session recap records what you did today. Topic resources and your written notes stay in Topics.'));
  };

  const log = () => {
    const live = sessions.filter(s => !s.removedAt).sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)));
    const gone = sessions.filter(s => s.removedAt);
    const row = (s, restore) => h('tr', {}, h('td', {}, s.date), h('td', {}, h('span', { class: 'track-tag ' + trackOf(s) }, trackLabel(s.track))), h('td', {}, s.subject), h('td', {}, nodeName(s.gid) || 'No topic selected'), h('td', {}, s.activity), h('td', {}, s.minutes), h('td', { class: 'mut' }, s.note || '—'),
      h('td', {}, restore ? h('button', { onclick: () => run(() => db.put('sessions', { ...s, removedAt: null }), 'restore session') }, 'Restore') :
        [s.activity === 'Assessment' || s.activity === 'Practice questions' ? h('a', { class: 'btnlink', href: assessmentLink(s.subject, s.gid) }, 'Add result') : null,
          h('button', { 'aria-label': 'Remove session', onclick: () => { if (confirm('Remove this session?')) run(() => db.put('sessions', { ...s, removedAt: new Date().toISOString() }), 'remove session'); } }, '×')]));
    const shown = byTrack(live, trackView);
    const trkSel = h('select', { 'aria-label': 'Track filter' }, [['', 'All tracks'], ['cpale', 'CPALE only'], ['integ', 'INTEG only']].map(([v, l]) => h('option', { value: v, selected: v === trackView }, l)));
    trkSel.addEventListener('change', () => { trackView = trkSel.value; draw(); });
    return h('section', { class: 'panel study-log' }, h('h2', {}, 'Study log'), h('p', { class: 'mut' }, 'Add time manually when you studied without the focus timer.'),
      h('div', { class: 'planner-fields' }, h('label', {}, 'Date', bind('date', 'date')), h('label', {}, 'Minutes', bind('minutes', 'number', { min: 1 })),
        h('button', { onclick: add }, 'Add manual session')),
      h('div', { class: 'tool' }, h('h3', { style: 'margin:0' }, 'Recent sessions'), trkSel, h('span', { class: 'mut' }, `${shown.length} shown`)),
      shown.length ? h('div', { class: 'table-scroll' }, h('table', {}, h('tr', {}, ['Date','Track','Subject','Topic','Activity','Minutes','Recap',''].map(x => h('th', {}, x))), shown.slice(0, showAll ? shown.length : 12).map(s => row(s, false)))) : h('p', { class: 'mut' }, trackView ? 'No sessions in this track yet.' : 'No sessions logged yet.'),
      shown.length > 12 ? h('button', { onclick: () => { showAll = !showAll; draw(); } }, showAll ? 'Show latest 12' : `Show all ${shown.length} sessions`) : null,
      gone.length ? h('button', { onclick: () => { removed = !removed; draw(); } }, `${removed ? 'Hide' : 'Show'} removed (${gone.length})`) : null,
      removed ? h('div', { class: 'table-scroll' }, h('table', {}, gone.map(s => row(s, true)))) : null);
  };

  const heatmap = () => {
    const year = heatMonth.getFullYear(), mon = heatMonth.getMonth(), first = new Date(year, mon, 1), count = new Date(year, mon + 1, 0).getDate(), totals = new Map();
    for (const s of sessions) if (!s.removedAt) totals.set(s.date, (totals.get(s.date) || 0) + s.minutes);
    const minutes = Array.from({ length: count }, (_, i) => totals.get(localISO(new Date(year, mon, i + 1))) || 0);
    const move = step => { heatMonth = new Date(year, mon + step, 1); draw(); };
    return h('section', { class: 'panel planner-heatmap' }, h('h2', {}, 'Daily focus hours'), h('p', { class: 'mut' }, 'Darker days mean more time studied.'),
      h('div', { class: 'heatmap-header' }, h('button', { 'aria-label': 'Previous month', onclick: () => move(-1) }, '‹'),
        h('div', {}, h('strong', {}, first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), h('div', {}, `${duration(minutes.reduce((a,b) => a+b, 0))} logged · ${minutes.filter(Boolean).length} study days`)),
        h('button', { 'aria-label': 'Next month', onclick: () => move(1) }, '›')),
      h('div', { class: 'heatmap-grid' }, ...['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => h('strong', {}, day)),
        ...Array.from({ length: (first.getDay() + 6) % 7 }, () => h('div', { 'aria-hidden': 'true' })),
        ...minutes.map((m, i) => h('div', { class: `heatmap-day heatmap-level-${m === 0 ? 0 : m < 60 ? 1 : m < 120 ? 2 : 3}`, title: `${localISO(new Date(year, mon, i + 1))}: ${duration(m)}` }, h('strong', {}, String(i + 1)), h('span', {}, m ? (m < 60 ? `${m}m` : duration(m)) : '—')))));
  };
  const draw = () => root.replaceChildren(h('header', { class: 'planner-header' }, h('h1', {}, 'Study'), h('p', {}, 'Focus on one topic, record what you did, and add results when you test yourself.')), focus(), h('div', { class: 'study-columns' }, log(), heatmap()));
  try { await load(); draw(); } catch (e) { report(e, 'study'); }
}
