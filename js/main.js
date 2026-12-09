import * as db from './db.js';
import { h, toast, report } from './ui.js';
import { syllabus, settings } from './views.js';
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
import { tasksPage } from './tasks-view.js';
import { registerPwa, initOffline } from './pwa.js';
const GROUPS = [
  ['STUDY', [['dashboard','Overview',dashboardPage],['study','Study',studyPage],['tasks','Tasks',tasksPage],['planner','Planner',plannerPage],['integ','Integ',integPage],['calendar','Calendar',calendarPage],['syllabus','Syllabus',syllabus]]],
  ['RESULTS', [['screening','Screening',screening],['assessments','Assessment History',assessments],['analytics','Analytics',analyticsPage]]],
  ['SETTINGS', [['settings','Settings',settings]]]
];
const HIDDEN = [['tools','Assessment types',toolsPage],['data','Data Management',dataMgmt]];
addEventListener('error', e => report(e.error || e.message, 'window'));
addEventListener('unhandledrejection', e => report(e.reason, 'promise'));
const nav = document.getElementById('nav'), main = document.getElementById('main');
const navLink = ([id,name]) => h('a', { href: '#/' + id, 'data-id': id }, h('span', { class: 'ic' }, name[0]), h('span', { class: 'lb' }, name));
nav.append(
  h('div', { class: 'brandbox' }, h('span', { class: 'logo' }, '⋆'), h('span', {}, h('strong', {}, 'Tickmark'), h('span', {}, 'CPALE · Integ · Life'))),
  ...GROUPS.map(([g, items]) => h('section', { class: 'navgroup' }, h('h3', {}, g), ...items.map(navLink))),
  h('div', { class: 'sidebarfoot' }, h('span', { class: 'av' }, 'ST'), h('div', {}, h('p', { class: 'text-sm font-bold', style: 'margin:0' }, 'Study space'), h('p', { class: 'text-sm', style: 'margin:0;color:var(--mut)' }, 'Dashboard preview'))));
document.getElementById('menu').addEventListener('click', () => document.body.classList.toggle(matchMedia('(max-width:800px)').matches ? 'open' : 'collapsed'));
nav.addEventListener('click', e => { if (e.target.closest('a')) document.body.classList.remove('open'); });
async function route() {
  const id = (location.hash.match(/^#\/(\w+)/) || [])[1] || 'dashboard';
  const all = [...GROUPS.flatMap(([,items]) => items), ...HIDDEN];
  const n = all.find(x => x[0] === id && x[2]) || all[0];
  main.dataset.route = n[0];
  nav.querySelectorAll('a').forEach(a => {
    const active = a.dataset.id === (['data','tools'].includes(n[0]) ? 'settings' : n[0]);
    a.classList.toggle('on', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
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
