// Build a calendar file (.ics) that Google Calendar can import. One-way copy, no account needed.
import { overall } from './model.js';
import { trackLabel } from './track.js';
import { classEntries } from './tasks.js';

const pad = n => String(n).padStart(2, '0');
const day = iso => iso.replace(/-/g, '');
const stamp = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const nextDay = iso => { const d = new Date(Date.parse(iso + 'T00:00:00Z') + 864e5); return d.toISOString().slice(0, 10); };
const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = line => {
  const out = []; let s = line;
  while (s.length > 73) { out.push(s.slice(0, 73)); s = ' ' + s.slice(73); }
  out.push(s); return out.join('\r\n');
};
const ev = ({ uid, date, end, time, endTime, title, desc, kind }) => {
  const lines = ['BEGIN:VEVENT', `UID:${uid}@tickmark.local`, `DTSTAMP:${stamp(new Date())}`];
  if (time) {
    lines.push(`DTSTART:${day(date)}T${time.replace(':', '')}00`);
    lines.push(`DTEND:${day(date)}T${(endTime || time).replace(':', '')}00`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${day(date)}`, `DTEND;VALUE=DATE:${day(end || nextDay(date))}`);
  }
  lines.push(`SUMMARY:${esc(title)}`);
  if (desc) lines.push(`DESCRIPTION:${esc(desc)}`);
  if (kind) lines.push(`CATEGORIES:${esc(kind)}`);
  lines.push('END:VEVENT');
  return lines.map(fold);
};

// items: { tasks, assessments, aRows, classes, term, exam, plan, integPlan, from, to }
export function buildIcs({ tasks = [], assessments = [], aRows = [], classes = [], term = {}, exam = '', plan = [], integPlan = [], recalls = [], events: personal = [], from = '', to = '' }) {
  const by = new Map();
  for (const r of aRows) (by.get(r.assessmentId) || by.set(r.assessmentId, []).get(r.assessmentId)).push(r);
  const list = [];
  for (const t of tasks) if (!t.removedAt && t.due && !t.done) list.push(ev({ uid: 'task-' + t.id, date: t.due, title: 'Task: ' + t.title, desc: trackLabel(t.kind) + (t.subject ? ' · ' + t.subject : ''), kind: 'TASK' }));
  for (const a of assessments) if (!a.removedAt && a.date) {
    const sc = overall(by.get(a.id) || []).score;
    list.push(ev({ uid: 'assess-' + a.id, date: a.date, title: 'Assessment: ' + a.name, desc: `${a.subject} · ${trackLabel(a.track)}${sc == null ? ' · scheduled' : ' · score ' + sc.toFixed(1) + '%'}`, kind: 'ASSESSMENT' }));
  }
  for (const c of classEntries(classes, from, to, term)) list.push(ev({ uid: `class-${c.key}`, date: c.date, time: c.start, endTime: c.end, title: `${c.subject} class`, desc: c.room || '', kind: 'CLASS' }));
  if (exam) list.push(ev({ uid: 'exam-cpale', date: exam, title: 'CPALE exam', kind: 'EXAM' }));
  if (term.start) list.push(ev({ uid: 'term-start', date: term.start, title: 'Term starts', kind: 'TERM' }));
  if (term.end) list.push(ev({ uid: 'term-end', date: term.end, title: 'Term ends', kind: 'TERM' }));
  for (const p of plan) if (!p.removedAt && p.date) list.push(ev({ uid: 'plan-' + p.id, date: p.date, time: /^\d{2}:\d{2}$/.test(p.start || '') ? p.start : '', endTime: p.end, title: `Study: ${p.subject} · ${p.name}`, desc: `${p.minutes} min · ${p.label || 'CPALE plan'}`, kind: 'STUDY' }));
  for (const p of integPlan) if (p.date && !p.removedAt) { const names = (p.topics || []).map(t => t.name).join(', '); list.push(ev({ uid: 'integ-' + p.id, date: p.date, time: /^\d{2}:\d{2}$/.test(p.start || '') ? p.start : '', endTime: p.end, title: p.block === 'review' ? `INTEG reviews${(p.recalls || []).length ? ': ' + p.recalls.length + ' topic' + (p.recalls.length === 1 ? '' : 's') : ''}` : `INTEG study: ${p.subject}${names ? ' · ' + names : ''}`, desc: `${p.minutes} min`, kind: 'STUDY' })); }
  for (const r of recalls) if (r.date) list.push(ev({ uid: 'recall-' + r.topicId, date: r.date, title: `INTEG recall: ${r.subject} · ${r.title}`, desc: 'Active recall', kind: 'STUDY' }));
  for (const e of personal) if (e.date) list.push(ev({ uid: 'personal-' + (e.id || e.date + '-' + e.title), date: e.date, time: e.time || '', title: 'Personal: ' + e.title, desc: e.notes || '', kind: 'PERSONAL' }));
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tickmark//Study calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...list, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}
