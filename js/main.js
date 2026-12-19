import * as db from './db.js';
import { h, toast, report } from './ui.js';
import { topics, settings, personal } from './views.js';
import { dashboardPage } from './dashboard.js';
import { screening } from './screening.js';
import { assessments } from './assessments.js';
import { dataMgmt, checkReminder } from './data.js';
import { analyticsPage } from './analytics-view.js';
import { toolsPage } from './tools.js';
import { plannerPage } from './planner-view.js';
import { studyPage } from './study-view.js';
import { calendarPage } from './calendar.js';
import { integPage } from './integ-view.js';
import { readerPage } from './reader-view.js';
import { tasksPage } from './tasks-view.js';
import { testbankPage } from './testbank-view.js';
import { quizPage } from './quiz-view.js';
import { registerPwa, initOffline } from './pwa.js';
// Groups keep the three parts of Tickmark apart, so Integ does not read as a CPALE page.
// Study and Tasks are shared by both trackers, so they have their own group.
const GROUPS = [
  ['WORKSPACE', [['study','Study',studyPage],['tasks','Tasks',tasksPage],['calendar','Calendar',calendarPage]]],
  ['INTEG', [['integ','INTEG',integPage]]],
  ['CPALE', [['dashboard','Overview',dashboardPage],['syllabus','Topics',topics],['planner','Planner',plannerPage]]],
  ['PERSONAL', [['personal','Personal',personal]]],
  ['RESULTS', [['screening','Rate',screening],['assessments','Assessment History',assessments],['analytics','Analytics',analyticsPage]]],
  ['TESTBANK', [['testbank','Testbank',testbankPage]]],
  ['SETTINGS', [['settings','Settings',settings]]]
];
// The notes reader has no nav link of its own: you reach it from a topic or a recall.
const HIDDEN = [['tools','Assessment types',toolsPage],['data','Data Management',dataMgmt],['reader','Notes reader',readerPage],['quiz','Quiz runner',quizPage]];
addEventListener('error', e => report(e.error || e.message, 'window'));
addEventListener('unhandledrejection', e => report(e.reason, 'promise'));
const nav = document.getElementById('nav'), main = document.getElementById('main');
const navLink = ([id,name]) => h('a', { href: '#/' + id, 'data-id': id }, h('span', { class: 'ic' }, name[0]), h('span', { class: 'lb' }, name));
// Folded groups are remembered on this device. The group of the open page always shows its links.
const CLOSED_KEY = 'tickmark.nav.closed';
const readClosed = () => {
  try { const v = JSON.parse(localStorage.getItem(CLOSED_KEY) || '[]'); return new Set(Array.isArray(v) ? v : []); }
  catch (e) { return new Set(); }
};
const closedGroups = readClosed();
const writeClosed = () => { try { localStorage.setItem(CLOSED_KEY, JSON.stringify([...closedGroups])); } catch (e) { /* private mode: the fold just does not stick */ } };
const groupsBox = h('div', { id: 'navgroups' });
let current = 'dashboard';
function drawNav() {
  groupsBox.replaceChildren(...GROUPS.map(([name, items]) => {
    const open = !closedGroups.has(name);
    const head = h('button', { class: 'nghead', type: 'button', 'aria-expanded': String(open), title: (open ? 'Fold ' : 'Open ') + name,
      onclick: () => { closedGroups.has(name) ? closedGroups.delete(name) : closedGroups.add(name); writeClosed(); drawNav(); } },
      h('span', { class: 'nlb' }, name), h('span', { class: 'chev' }, open ? '▾' : '▸'));
    return h('section', { class: 'navgroup' }, head, open ? h('div', {}, ...items.map(navLink)) : null);
  }));
  nav.querySelectorAll('a').forEach(a => {
    const active = a.dataset.id === (['data', 'tools'].includes(current) ? 'settings' : current);
    a.classList.toggle('on', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
nav.append(
  h('div', { class: 'brandbox' }, h('span', { class: 'logo' }, '⋆'), h('span', {}, h('strong', {}, 'Tickmark'), h('span', {}, 'CPALE · INTEG · Life'))),
  groupsBox,
  h('div', { class: 'sidebarfoot' }, h('span', { class: 'av' }, 'ST'), h('div', {}, h('p', { class: 'text-sm font-bold', style: 'margin:0' }, 'Study space'), h('p', { class: 'text-sm', style: 'margin:0;color:var(--mut)' }, 'Dashboard preview'))));
document.getElementById('menu').addEventListener('click', () => document.body.classList.toggle(matchMedia('(max-width:800px)').matches ? 'open' : 'collapsed'));
nav.addEventListener('click', e => { if (e.target.closest('a')) document.body.classList.remove('open'); });
async function route() {
  const id = (location.hash.match(/^#\/(\w+)/) || [])[1] || 'dashboard';
  const all = [...GROUPS.flatMap(([,items]) => items), ...HIDDEN];
  const n = all.find(x => x[0] === id && x[2]) || all[0];
  current = n[0];
  main.dataset.route = n[0];
  // Opening a page opens its group, so a link is never hidden behind your last fold.
  const grp = GROUPS.find(([, items]) => items.some(([id]) => id === n[0]));
  if (grp && closedGroups.delete(grp[0])) writeClosed();
  drawNav();
  main.replaceChildren();
  try {
    await n[2](main);
    // Appended after the page renders: the tools page replaces main's children, which used to wipe this link.
    if (['data','tools'].includes(n[0])) main.prepend(h('a', { class:'btnlink', href:'#/settings', style:'margin-bottom:12px;display:inline-block' }, '← Back to Settings'));
    if (n[0] === 'settings') main.append(
      h('section', { class:'panel', style:'margin-top:12px' }, h('h2', {}, 'Assessment types'), h('p', { class:'mut' }, 'Configure the practice methods available when adding assessment results.'), h('a', { class:'btnlink', href:'#/tools' }, 'Manage assessment types')),
      h('section', { class:'panel', style:'margin-top:12px' }, h('h2', {}, 'Data Management'), h('p', { class:'mut' }, 'Back up, export, restore, or reset your study records. No daily setup is needed.'), h('a', { class:'btnlink', href:'#/data' }, 'Manage study data')));
  } catch (e) { report(e, 'view ' + n[0]); main.append(h('p', { class: 'err' }, 'This page failed to load. See Settings > error log.')); }
}
addEventListener('hashchange', route);
(async () => {
  try { await db.init(); await db.seed(); } catch (e) { toast('Storage unavailable: ' + e.message, 'err'); }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  route(); checkReminder(); registerPwa(); initOffline();
})();
