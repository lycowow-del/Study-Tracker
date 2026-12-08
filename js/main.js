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
import { calendarPage } from './calendar.js';
import { registerPwa, initOffline } from './pwa.js';
const GROUPS = [
  ['WORKSPACE', [['dashboard','Command Center',dashboardPage],['syllabus','Syllabus',syllabus],['screening','Screening',screening],['assessments','Assessments',assessments],['analytics','Analytics',analyticsPage]]],
  ['STUDY & SETTINGS', [['planner','Planner',plannerPage],['tools','Study Tools',toolsPage],['data','Data Management',dataMgmt],['calendar','Calendar',calendarPage],['settings','Settings',settings]]]
];
addEventListener('error', e => report(e.error || e.message, 'window'));
addEventListener('unhandledrejection', e => report(e.reason, 'promise'));
const nav = document.getElementById('nav'), main = document.getElementById('main');
const navLink = ([id,name]) => h('a', { href: '#/' + id, 'data-id': id }, h('span', { class: 'ic' }, name[0]), h('span', { class: 'lb' }, name));
nav.append(
  h('div', { class: 'brandbox' }, h('span', { class: 'logo' }, '⋆'), h('span', {}, h('strong', {}, 'CPALE Tracker'), h('span', {}, 'Study workspace'))),
  ...GROUPS.map(([g, items]) => h('section', { class: 'navgroup' }, h('h3', {}, g), ...items.map(navLink))),
  h('div', { class: 'sidebarfoot' }, h('span', { class: 'av' }, 'ST'), h('div', {}, h('p', { class: 'text-sm font-bold', style: 'margin:0' }, 'Study space'), h('p', { class: 'text-sm', style: 'margin:0;color:var(--mut)' }, 'Dashboard preview'))));
document.getElementById('menu').addEventListener('click', () => document.body.classList.toggle(matchMedia('(max-width:800px)').matches ? 'open' : 'collapsed'));
nav.addEventListener('click', e => { if (e.target.closest('a')) document.body.classList.remove('open'); });
async function route() {
  const id = (location.hash.match(/^#\/(\w+)/) || [])[1] || 'dashboard';
  const all = GROUPS.flatMap(([,items]) => items);
  const n = all.find(x => x[0] === id && x[2]) || all[0];
  nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.id === n[0]));
  main.replaceChildren();
  try { await n[2](main); } catch (e) { report(e, 'view ' + n[0]); main.append(h('p', { class: 'err' }, 'This page failed to load. See Settings > error log.')); }
}
addEventListener('hashchange', route);
(async () => {
  try { await db.init(); await db.seed(); } catch (e) { toast('Storage unavailable: ' + e.message, 'err'); }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  route(); checkReminder(); registerPwa(); initOffline();
})();
