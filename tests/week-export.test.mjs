// Timed plan blocks reach the calendar export as timed events. Run: node tests/week-export.test.mjs
import assert from 'node:assert/strict';
import { buildIcs } from '../js/ics.js';
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };
const text = buildIcs({
  plan: [{ id: 'p1', date: '2026-12-21', subject: 'FAR', name: 'Receivables', minutes: 60, label: 'Make notes', start: '13:00', end: '14:00' }, { id: 'p2', date: '2026-12-22', subject: 'TAX', name: 'Old item', minutes: 30 }],
  integPlan: [{ id: 'i1', date: '2026-12-21', subject: 'MAS', block: 'study', topics: [{ id: 't', name: 'CVP' }], minutes: 120, start: '10:00', end: '12:00' },
    { id: 'i2', date: '2026-12-21', subject: 'Reviews', block: 'review', recalls: [{ id: 'a', name: 'x' }, { id: 'b', name: 'y' }], minutes: 60, start: '09:00', end: '10:00' }]
}).replace(/\r\n /g, '');
ok('a timed CPALE block exports with its clock time, an untimed one stays all-day', () => {
  assert.match(text, /DTSTART:20261221T130000/); assert.match(text, /DTEND:20261221T140000/);
  assert.match(text, /DTSTART;VALUE=DATE:20261222/);
});
ok('INTEG study blocks are timed; review blocks say how many topics are due', () => {
  assert.match(text, /DTSTART:20261221T100000[\s\S]*?SUMMARY:INTEG study: MAS/);
  assert.match(text, /SUMMARY:INTEG reviews: 2 topics/); assert.match(text, /DTSTART:20261221T090000/);
});
console.log(n + ' checks passed');
