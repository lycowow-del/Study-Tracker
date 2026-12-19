import { h, toast, report, hint } from './ui.js';
import { classifyLink, copyText } from './links.js';
import { nodeCode, nodeTitle, nextCode, nextChildCode, movedOrders, validateNode } from './syllabus-edit.js';
import * as db from './db.js';
import { SUBJECTS, progress, kidsOf, filesUnder, markRemoved, restore, nextOrder, daysLeft, localISO, applyBlockCodes, selfRollup, nodeTrack } from './model.js';
import { activeBlock, daysTo, validateBlocks, tosLabel, isDate } from './sprint2.js';
import { APP_LABEL as APP_VERSION } from './version.js';
import { pwaPanel } from './pwa.js';
import { liveDocs, removeDoc, docsUsage } from './docs.js';
import { aiCfg, DEFAULT_MODEL, SUGGESTED_MODELS, KEY_SETTING, todayISO } from './gemini.js';
import { fmtSize } from './doc-text.js';
const STATUSES = ['Core', 'Optional', 'Visitor', 'Gap', 'Reserved'];
const bar = p => h('div', { class: 'bar' }, h('i', { style: `width:${p.pct}%` }));
const ask = (m, d = '') => { const v = prompt(m, d); return v && v.trim() ? v.trim() : null; };
let curSubj = 'FAR';
export const getSubj = () => curSubj;
const MOODS = [[1, '😞', 'Low'], [2, '🙁', 'Down'], [3, '😐', 'Okay'], [4, '🙂', 'Good'], [5, '😄', 'Great']];
const moodEmoji = value => (MOODS.find(x => x[0] === value) || [])[1] || '·';
const moodWord = value => (MOODS.find(x => x[0] === value) || [])[2] || '';
const ENERGY = [[1, 'Drained'], [2, 'Low'], [3, 'Okay'], [4, 'Good'], [5, 'Charged']];
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export async function personal(root) {
  const S = { date: localISO(), mood: null, energy: null, text: '', editId: '', range: 14, q: '', refocus: false, evTitle: '', evDate: localISO(), evTime: '', evNotes: '', evEdit: '' };
  let entries = [], events = [], sessions = [];
  const load = async () => {
    const rec = (await db.get('settings', 'journal')) || {}; entries = Array.isArray(rec.entries) ? rec.entries : [];
    const ev = (await db.get('settings', 'personalEvents')) || {}; events = Array.isArray(ev.items) ? ev.items.filter(x => x && isDate(String(x.date || ''))) : [];
    sessions = (await db.all('sessions')).filter(s => !s.removedAt);
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  const saveJournal = list => db.put('settings', { key: 'journal', entries: list });
  const saveEvents = list => db.put('settings', { key: 'personalEvents', items: list });
  const picker = (label, options, get, set) => {
    const btns = options.map(([v, l]) => {
      const b = h('button', { type: 'button', class: 'pick' + (get() === v ? ' on' : ''), 'aria-pressed': String(get() === v), title: l, onclick: () => { set(get() === v ? null : v); btns.forEach(x => { const on = get() === x._v; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); } }, label(v, l));
      b._v = v; return b;
    });
    return h('div', { class: 'pick-row' }, ...btns);
  };
  const draw = () => {
    // ---- check-in: mood and energy in one tap each, text optional ----
    const date = h('input', { type: 'date', value: S.date, 'aria-label': 'Check-in date' });
    date.addEventListener('change', () => { S.date = date.value; });
    const text = h('textarea', { rows: 3, placeholder: 'Optional: what happened today? What do you want to remember?', 'aria-label': 'Journal entry' }, S.text);
    text.addEventListener('input', () => { S.text = text.value; });
    const reset = () => { S.editId = ''; S.mood = null; S.energy = null; S.text = ''; S.date = localISO(); };
    const save = () => {
      const body = S.text.trim();
      if (!isDate(S.date)) { toast('Enter a valid check-in date.', 'err'); return; }
      if (S.mood == null && !body) { toast('Pick a mood or write something.', 'err'); return; }
      const now = new Date().toISOString();
      run(async () => {
        if (S.editId) await saveJournal(entries.map(x => (x.id === S.editId ? { ...x, date: S.date, mood: S.mood, energy: S.energy, text: body, updatedAt: now } : x)));
        else await saveJournal([{ id: 'j' + Date.now().toString(36), date: S.date, mood: S.mood, energy: S.energy, text: body, createdAt: now }, ...entries]);
        reset();
      }, 'save journal entry');
    };
    const checkin = h('section', { class: 'panel' },
      h('h2', {}, S.editId ? 'Edit check-in' : 'Daily check-in'),
      h('div', { class: 'journal-form' }, h('label', {}, 'Date', date)),
      h('div', { class: 'ci-label' }, 'Mood'), picker((v, l) => `${moodEmoji(v)} ${l}`, MOODS.map(([v, , l]) => [v, l]), () => S.mood, v => { S.mood = v; }),
      h('div', { class: 'ci-label' }, 'Energy (optional)'), picker((v, l) => `${v} ${l}`, ENERGY, () => S.energy, v => { S.energy = v; }),
      h('div', { class: 'ci-label' }, 'Note (optional)'), text,
      h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: save }, S.editId ? 'Update check-in' : '+ Save check-in'), S.editId ? h('button', { onclick: () => { reset(); draw(); } }, 'Cancel') : null));

    // ---- rhythm: mood, energy and study minutes per day, side by side ----
    const mins = new Map(); for (const s of sessions) mins.set(s.date, (mins.get(s.date) || 0) + (Number(s.minutes) || 0));
    const latest = iso => entries.filter(e => e.date === iso).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const days = []; for (let i = S.range - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(localISO(d)); }
    const rows = days.map(iso => { const l = latest(iso), m = (l.find(e => e.mood != null) || {}).mood ?? null, en = (l.find(e => e.energy != null) || {}).energy ?? null; return { iso, mood: m, energy: en, min: mins.get(iso) || 0 }; });
    const maxMin = Math.max(60, ...rows.map(r => r.min));
    const moods = rows.filter(r => r.mood != null).map(r => r.mood), energies = rows.filter(r => r.energy != null).map(r => r.energy);
    const low = rows.filter(r => r.mood != null && r.mood <= 2), rest = rows.filter(r => r.mood != null && r.mood >= 3);
    const insight = low.length >= 3 && rest.length >= 3 ? `On your ${low.length} low-mood days you studied ${Math.round(avg(low.map(r => r.min)))} min on average, against ${Math.round(avg(rest.map(r => r.min)))} min on the other ${rest.length}. A small sample, so read it as a hint, not a cause.` : '';
    const grid = h('div', { class: 'rhy' }, ...rows.map(r => h('div', { class: 'rhy-d', title: `${r.iso}${r.mood ? ' · mood ' + moodWord(r.mood) : ''}${r.energy ? ' · energy ' + r.energy + '/5' : ''} · ${r.min} min studied` },
      h('span', { class: 'rhy-date' }, r.iso.slice(8)),
      h('b', { class: 'rhy-cell' + (r.mood ? ' mood-' + r.mood : '') }, r.mood ? moodEmoji(r.mood) : '·'),
      h('span', { class: 'rhy-en' }, r.energy != null ? String(r.energy) : '·'),
      h('div', { class: 'rhy-bar' }, h('i', { style: `height:${Math.round(100 * r.min / maxMin)}%` })),
      h('span', { class: 'rhy-min' }, r.min ? String(r.min) : ''))));
    const rangeBtn = n => h('button', { class: S.range === n ? 'on' : '', onclick: () => { S.range = n; draw(); } }, n + ' days');
    const rhythm = h('section', { class: 'panel', style: 'margin-top:10px' },
      h('div', { class: 'hrow1', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Mood, energy and study'), h('div', { class: 'tool', style: 'margin:0 0 0 auto' }, rangeBtn(14), rangeBtn(30))),
      grid,
      h('p', { class: 'mut', style: 'margin:6px 0 0' }, 'Per day: mood, energy (1 to 5), then a bar for minutes studied from the Study log. A dot means no check-in.'),
      h('div', { class: 'mut', style: 'margin-top:4px' }, `Average mood ${moods.length ? avg(moods).toFixed(1) + '/5' : '–'} · energy ${energies.length ? avg(energies).toFixed(1) + '/5' : '–'} · ${Math.round(avg(rows.map(r => r.min)))} min studied per day · ${moods.length} of ${rows.length} days checked in.`),
      insight ? h('div', { class: 'mut', style: 'margin-top:4px' }, insight) : null);

    // ---- events: upcoming first, past folded, editable ----
    const evTitle = h('input', { type: 'text', placeholder: 'Event title', value: S.evTitle, 'aria-label': 'Personal event title' });
    evTitle.addEventListener('input', () => { S.evTitle = evTitle.value; });
    const evDate = h('input', { type: 'date', value: S.evDate, 'aria-label': 'Personal event date' });
    evDate.addEventListener('change', () => { S.evDate = evDate.value; });
    const evTime = h('input', { type: 'time', value: S.evTime, 'aria-label': 'Personal event time' });
    evTime.addEventListener('change', () => { S.evTime = evTime.value; });
    const evNotes = h('input', { type: 'text', placeholder: 'Notes (optional)', value: S.evNotes, 'aria-label': 'Personal event notes' });
    evNotes.addEventListener('input', () => { S.evNotes = evNotes.value; });
    const resetEv = () => { S.evTitle = ''; S.evNotes = ''; S.evTime = ''; S.evEdit = ''; S.evDate = localISO(); };
    const addEvent = () => {
      const title = S.evTitle.trim();
      if (!title) { toast('Give the event a title.', 'err'); return; }
      if (!isDate(S.evDate)) { toast('Enter a valid event date.', 'err'); return; }
      run(async () => {
        if (S.evEdit) await saveEvents(events.map(x => (x.id === S.evEdit ? { ...x, title, date: S.evDate, time: S.evTime, notes: S.evNotes.trim() } : x)));
        else await saveEvents([...events, { id: 'e' + Date.now().toString(36), title, date: S.evDate, time: S.evTime, notes: S.evNotes.trim(), createdAt: new Date().toISOString() }]);
        resetEv();
      }, 'save personal event');
    };
    evTitle.addEventListener('keydown', e => { if (e.key === 'Enter') addEvent(); });
    const today = localISO(), when = d => (d === today ? 'Today' : d === localISO(new Date(Date.now() + 864e5)) ? 'Tomorrow' : d);
    const byDate = (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time).localeCompare(String(b.time));
    const upcoming = events.filter(e => e.date >= today).sort(byDate), past = events.filter(e => e.date < today).sort((a, b) => byDate(b, a));
    const evRow = e => h('div', { class: 'personal-event' }, h('b', {}, e.title), h('span', { class: 'mut' }, `${when(e.date)}${e.time ? ' · ' + e.time : ''}${e.notes ? ' · ' + e.notes : ''}`),
      h('button', { 'aria-label': 'Edit event ' + e.title, onclick: () => { Object.assign(S, { evEdit: e.id, evTitle: e.title, evDate: e.date, evTime: e.time || '', evNotes: e.notes || '' }); draw(); } }, 'Edit'),
      h('button', { 'aria-label': 'Remove event ' + e.title, onclick: () => { if (confirm(`Remove "${e.title}"?`)) run(() => saveEvents(events.filter(x => x.id !== e.id)), 'delete personal event'); } }, '×'));
    const evPanel = h('section', { class: 'panel', style: 'margin-top:10px' },
      h('h2', {}, `Personal events (${upcoming.length} upcoming)`),
      h('p', { class: 'mut', style: 'margin-top:0' }, 'These events show on the Calendar under the Personal filter.'),
      h('div', { class: 'task-form' }, evTitle, evDate, evTime, evNotes, h('button', { class: S.evEdit ? 'btn-primary' : '', onclick: addEvent }, S.evEdit ? 'Update event' : '+ Add event'), S.evEdit ? h('button', { onclick: () => { resetEv(); draw(); } }, 'Cancel') : null),
      upcoming.length ? upcoming.map(evRow) : h('p', { class: 'mut' }, 'Nothing upcoming. Add an event above.'),
      past.length ? h('details', { class: 'more', style: 'margin-top:8px' }, h('summary', {}, `Past events (${past.length})`), past.map(evRow)) : null);

    // ---- journal: searchable, with previews and edit ----
    const q = S.q.trim().toLowerCase();
    const list = [...entries].filter(e => !q || (e.text || '').toLowerCase().includes(q) || e.date.includes(q)).sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)));
    const search = h('input', { type: 'search', placeholder: 'Search entries', value: S.q, 'aria-label': 'Search journal', style: 'max-width:240px' });
    search.addEventListener('input', () => { S.q = search.value; S.refocus = true; draw(); });
    if (S.refocus) { S.refocus = false; queueMicrotask(() => { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }); }
    const jPanel = h('section', { class: 'panel', style: 'margin-top:10px' },
      h('div', { class: 'hrow1', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, `Journal (${list.length}${q ? ' found' : ''})`), h('div', { style: 'margin-left:auto' }, search)),
      list.length ? list.map(e => h('details', { class: 'journal-entry' },
        h('summary', {}, h('b', {}, e.date), e.mood ? h('span', { class: 'mood-chip mood-' + e.mood, title: moodWord(e.mood) }, moodEmoji(e.mood)) : null,
          e.energy ? h('span', { class: 'mood-chip', title: 'Energy ' + e.energy + '/5' }, '⚡ ' + e.energy) : null,
          h('span', { class: 'mut jprev' }, (e.text || '').replace(/\s+/g, ' ').slice(0, 90) || 'Check-in only')),
        e.text ? h('p', {}, e.text) : null,
        h('div', { class: 'tool', style: 'margin:0' }, h('button', { onclick: () => { Object.assign(S, { editId: e.id, date: e.date, mood: e.mood ?? null, energy: e.energy ?? null, text: e.text || '' }); draw(); scrollTo({ top: 0, behavior: 'smooth' }); } }, 'Edit'),
          h('button', { onclick: () => { if (confirm('Delete this entry?')) run(() => saveJournal(entries.filter(x => x.id !== e.id)), 'delete journal entry'); } }, 'Delete'))))
        : h('p', { class: 'mut' }, q ? 'No entry matches your search.' : 'No entries yet. Save your first check-in above.'));
    root.replaceChildren(h('h1', {}, 'Personal'), h('p', { class: 'mut' }, 'A daily check-in, your own events and a journal. It stays on this device.'), checkin, rhythm, evPanel, jPanel);
  };
  try { await load(); draw(); } catch (e) { report(e, 'personal'); }
}
export const setSubj = s => { curSubj = s; };

export async function syllabus(root) {
  const param = k => { const m = location.hash.match(new RegExp('[?&]' + k + '=([^&]*)')); return m ? decodeURIComponent(m[1]) : ''; };
  const wantSubj = param('subj'), wantFocus = param('focus');
  if (SUBJECTS.includes(wantSubj)) curSubj = wantSubj;
  // A focus id arrives from the Command Center "Open" links: show that subtopic, scrolled to and highlighted.
  const S = { subj: curSubj, filter: 'all', flag: '', reserved: !!wantFocus, open: new Set(), edit: '', add: null, hl: wantFocus };
  let nodes, rec, subs, flags, blocks;
  const load = async () => {
    // This page is the CPALE syllabus. INTEG topics live in the same store but stay on their own tab.
    nodes = (await db.all('nodes')).filter(n => nodeTrack(n) === 'cpale'); subs = await db.all('subjects'); flags = (await db.all('flags')).sort((a, b) => a.order - b.order);
    blocks = await db.blocksCfg();
    rec = Object.fromEntries((await db.all('progress')).map(r => [r.id, r]));
  };
  const run = async (fn, ctx) => { try { await fn(); await load(); draw(); } catch (e) { report(e, ctx); } };
  // E4: re-import a subject from a pasted spreadsheet. Matching is by code, so ticks, links and
  // comments stay on the items they belong to even when titles or order change.
  function parseSheet(text) {
    const lines = text.trim().split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return [];
    const delim = lines[0].includes('\t') ? '\t' : ',';
    const rows = lines.map(l => l.split(delim).map(c => c.trim().replace(/^"|"$/g, '')));
    if (/chapter|code|topic|subtopic|title/i.test((rows[0][0] || '') + ' ' + (rows[0][1] || '') + ' ' + (rows[0][2] || ''))) rows.shift();
    const chapters = new Map();
    for (const r of rows) {
      const chCode = r[0] || '', chTitle = r[1] || chCode;
      const subCode = r[2] || '', subTitle = r[3] || (subCode ? '' : 'Notes');
      const tos = r[4] === '' || r[4] == null ? null : Number(r[4]);
      if (!chapters.has(chCode)) chapters.set(chCode, { code: chCode, title: chTitle, tos: null, subs: [] });
      const ch = chapters.get(chCode);
      if (chTitle) ch.title = chTitle;
      if (tos != null && !Number.isNaN(tos)) { if (ch.subs.length === 0 && !subCode && !subTitle) ch.tos = tos; }
      const subTos = r[5] === '' || r[5] == null ? (tos != null && !Number.isNaN(tos) ? tos : null) : Number(r[5]);
      if (subCode || subTitle) ch.subs.push({ code: subCode, title: subTitle || 'Notes', tos: subTos != null && !Number.isNaN(subTos) ? subTos : null });
    }
    for (const ch of chapters.values()) { if (!ch.subs.length) ch.subs.push({ code: '', title: 'Notes', tos: ch.tos }); }
    // chapter tos = sum of its subs when the sheet did not give a chapter-level weight
    for (const ch of chapters.values()) { if (ch.tos == null) { const s = ch.subs.reduce((a, r) => a + (r.tos || 0), 0); if (s > 0) ch.tos = s; } }
    return [...chapters.values()];
  }
  function importPanel(subj) {
    const box = h('details', { class: 'panel', style: 'margin-top:10px' });
    const ta = h('textarea', { rows: 8, style: 'width:100%;font:12px/1.4 monospace', placeholder: 'Paste the sheet here (tab-separated or comma-separated). Columns: chapter code, chapter title, subtopic code, subtopic title, TOS (optional), subtopic TOS (optional). A header row is skipped automatically.' });
    const subjSel = h('select', {}, SUBJECTS.map(s => h('option', { value: s, selected: s === subj }, s)));
    const preview = h('div', { class: 'mut' }, 'Nothing parsed yet.');
    let parsed = null;
    const doParse = () => {
      parsed = parseSheet(ta.value);
      const nodes = S.nodes || []; // not loaded here; re-fetch
      db.all('nodes').then(all => {
        const cur = all.filter(n => n.subject === subjSel.value && nodeTrack(n) === 'cpale' && !n.removedAt);
        const groups = cur.filter(n => n.kind === 'group'), files = cur.filter(n => n.kind === 'file');
        const leafFiles = files.filter(f => !files.some(x => x.parent === f.id));
        const byG = new Map(groups.map(g => [g.code, g]));
        const findG = code => byG.get(code) || groups.find(g => g.ref === code);
        const addedG = parsed.filter(c => !findG(c.code));
        const removedG = groups.filter(g => !parsed.some(c => c.code === g.code || c.code === g.ref));
        const renamedG = parsed.filter(c => findG(c.code) && findG(c.code).name !== c.title);
        let addedF = 0, removedF = 0, renamedF = 0, tosF = 0;
        for (const ch of parsed) {
          const g = findG(ch.code); if (!g) continue;
          const curF = leafFiles.filter(f => f.parent === g.id), byF = code => curF.find(f => f.code === code || (code && f.ref === code));
          for (const r of ch.subs) { const f = byF(r.code); if (!f) addedF++; else { if (f.name !== r.title) renamedF++; if (r.tos != null && f.tos !== r.tos) tosF++; } }
          for (const f of curF) if (!ch.subs.some(r => r.code === f.code || (r.code && f.ref === r.code))) removedF++;
        }
        const lines = [];
        if (addedG.length) lines.push(`New chapters: ${addedG.map(c => c.code).join(', ')}`);
        if (removedG.length) lines.push(`Removed chapters: ${removedG.map(g => g.code).join(', ')}`);
        if (renamedG.length) lines.push(`Renamed chapters: ${renamedG.map(c => `${c.code} (${byG.get(c.code).name} -> ${c.title})`).join('; ')}`);
        lines.push(`Subtopics: ${addedF} added, ${removedF} removed, ${renamedF} renamed, ${tosF} weight change(s).`);
        lines.push(`Parsed ${parsed.length} chapter(s), ${parsed.reduce((a, c) => a + c.subs.length, 0)} trackable row(s).`);
        preview.replaceChildren(...lines.map(l => h('div', {}, l)));
      });
    };
    const doApply = async () => {
      if (!parsed || !parsed.length) { toast('Parse a sheet first.', 'err'); return; }
      const subject = subjSel.value;
      if (!confirm(`Apply this import to ${subject}? Removed items are hidden, not deleted, and ticks are kept on matched codes.`)) return;
      const all = await db.all('nodes');
      const topic = all.find(n => n.kind === 'topic' && n.subject === subject && nodeTrack(n) === 'cpale') || { id: `t:${subject}:tos`, subject, kind: 'topic', parent: null, code: '', name: subject, order: 0, status: '', tags: '', note: '', removedAt: null };
      const now = new Date().toISOString();
      await db.put('nodes', { ...topic, updatedAt: now });
      const cur = all.filter(n => n.subject === subject && nodeTrack(n) === 'cpale' && !n.removedAt);
      const groups = cur.filter(n => n.kind === 'group'), files = cur.filter(n => n.kind === 'file');
      const byG = new Map(groups.map(g => [g.code, g]));
      const findG = code => byG.get(code) || groups.find(g => g.ref === code);
      const usedG = new Set(), usedF = new Set();
      let go = groups.length;
      for (const ch of parsed) {
        let g = findG(ch.code);
        if (!g) { const gid = `g:${subject}:tos|${ch.code}`; g = { id: gid, subject, kind: 'group', parent: topic.id, code: ch.code, ref: ch.code, name: ch.title, tos: ch.tos, order: go++, status: '', tags: '', note: '', removedAt: null, createdAt: now, updatedAt: now }; }
        else { g = { ...g, name: ch.title, tos: ch.tos != null ? ch.tos : g.tos, removedAt: null, updatedAt: now }; }
        await db.put('nodes', g); usedG.add(g.id);
        const curF = files.filter(f => f.parent === g.id && !files.some(x => x.parent === f.id));
        const findF = r => curF.find(f => (r.code && (f.code === r.code || f.ref === r.code)) || (!r.code && f.name === r.title));
        let fo = curF.length;
        for (const r of ch.subs) {
          let f = findF(r);
          if (!f) { const fid = `n:${subject}:tos:${ch.code}:${r.code || '_'}`; f = { id: fid, subject, kind: 'file', parent: g.id, code: r.code || '', ref: r.code || '', name: r.title, tos: r.tos, order: fo++, status: 'Core', tags: '', note: '', removedAt: null, createdAt: now, updatedAt: now }; }
          else { f = { ...f, name: r.title, tos: r.tos != null ? r.tos : f.tos, removedAt: null, updatedAt: now }; }
          await db.put('nodes', f); usedF.add(f.id);
        }
        for (const f of curF) if (!usedF.has(f.id)) await db.put('nodes', { ...f, removedAt: now, updatedAt: now });
        usedF.clear();
      }
      for (const g of groups) if (!usedG.has(g.id)) await db.put('nodes', { ...g, removedAt: now, updatedAt: now });
      toast('Import applied.');
      await load(); draw();
    };
    box.append(h('summary', {}, 'Re-import from a spreadsheet (E4)'),
      h('div', { style: 'margin-top:8px' }, 'Subject: ', subjSel, ' ', h('button', { onclick: doParse }, 'Preview'), ' ', h('button', { onclick: doApply }, 'Apply')),
      ta, preview);
    subjSel.addEventListener('change', doParse);
    ta.addEventListener('input', () => { /* parse on demand */ });
    return box;
  }
  const base = id => rec[id] || { id, done: false, link: '', comment: '', flags: [] };
  const saveRec = (id, patch) => run(() => db.put('progress', { ...base(id), ...patch, updatedAt: new Date().toISOString() }), 'save progress');
  const saveQuiet = (id, patch) => { rec[id] = { ...base(id), ...patch, updatedAt: new Date().toISOString() }; return db.put('progress', rec[id]).catch(e => report(e, 'save comment')); };
  const done = id => !!(rec[id] && rec[id].done);
  const newId = kind => (kind === 'file' ? 'n' : kind[0]) + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const putNode = (n, ctx) => run(() => db.put('nodes', n), ctx || 'save node');
  const kidsNow = () => kidsOf(nodes);
  const sibsOf = parent => (kidsNow().get(parent || 'root:' + S.subj) || []).filter(n => n.kind !== 'file');
  // A block code carries its whole path (4100 sits inside 4000), so it has to be unique across the
  // subject, not just among its siblings: a repeat means one of them is in the wrong branch.
  const clash = (code, selfId) => !!code && nodes.some(x => x.id !== selfId && !x.removedAt && x.subject === S.subj && nodeCode(x) === code);
  const addNode = (kind, parent, v) => {
    if (clash(v.code, '')) { toast(`Code ${v.code} is already used in ${S.subj}.`, 'err'); return false; }
    run(() => db.put('nodes', { id: newId(kind), subject: S.subj, kind, parent: parent || null, code: v.code, name: v.title,
      status: kind === 'file' ? 'Core' : '', tags: '', note: '', order: nextOrder(nodes, parent || null, S.subj), removedAt: null }), 'add');
    return true;
  };
  const saveNode = (n, v) => {
    if (clash(v.code, n.id)) { toast(`Code ${v.code} is already used in ${S.subj}.`, 'err'); return false; }
    putNode({ ...n, code: v.code, name: v.title }, 'save node'); return true;
  };
  // One editor for adding and for editing: the same code + title fields everywhere.
  const nodeForm = (init, save, cancel, note) => {
    const c = h('input', { type: 'text', value: init.code, placeholder: 'code', 'aria-label': 'Code', style: 'width:96px' });
    const t = h('input', { type: 'text', value: init.title, placeholder: 'title', 'aria-label': 'Title' });
    const commit = () => {
      const v = validateNode({ code: c.value, title: t.value });
      if (!v.ok) { toast(v.msg, 'err'); return; }
      save(v);
    };
    t.addEventListener('keydown', e => { if (e.key === 'Enter') commit(); });
    return h('div', { class: 'ann', style: 'margin-left:0' },
      h('div', { class: 'tool' }, c, t, h('button', { onclick: commit }, 'Save'), h('button', { onclick: cancel }, 'Cancel')),
      note ? h('div', { class: 'mut' }, note) : null);
  };
  const addForm = (kind, parent) => {
    const kids = kidsNow(), par = parent ? nodes.find(x => x.id === parent) : null;
    const sibKind = kind === 'file' ? 'file' : kind === 'topic' ? 'topic' : 'group';
    const sibs = (kids.get(parent || 'root:' + S.subj) || []).filter(x => x.kind === sibKind);
    const def = kind === 'topic' ? '' : nextChildCode(par || {}, sibs);
    return nodeForm({ code: def, title: '' }, v => { if (addNode(kind, parent, v)) S.add = null; }, () => { S.add = null; draw(); },
      kind === 'file' ? 'A title is required. The code is filled in for you: a row under 4100 becomes 4101, and a row under that becomes 4101.01.' : 'Code and title are separate here; ticks, links and ratings stay attached to this item.');
  };
  const move = (n, sibs, dir) => {
    const arr = [...sibs].sort((a, b) => a.order - b.order);
    const i = arr.findIndex(x => x.id === n.id), j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    run(() => db.putMany('nodes', movedOrders(arr, i, dir)), 'reorder');
  };
  const remove = n => {
    const fs = filesUnder(n.id, kidsOf(nodes)), t = fs.filter(f => done(f.id)).length;
    const msg = n.kind === 'file' ? `Remove "${nodeTitle(n)}"?` : `Remove "${nodeTitle(n)}" with ${fs.length} file(s) (${t} ticked)?`;
    if (confirm(msg + ' You can restore it from Settings > Recently removed.')) run(() => db.putMany('nodes', markRemoved(nodes, n.id, new Date().toISOString())), 'remove');
  };
  // Clickable notes links. Office paths open the desktop app; other local paths get Copy instead of Open.
  const linkCell = (n, r) => {
    const c = classifyLink(r.link);
    const inp = h('input', { type: 'text', class: 'link', placeholder: 'notes link', value: r.link || '', 'aria-label': 'Notes link: ' + nodeTitle(n) });
    inp.addEventListener('change', () => saveRec(n.id, { link: inp.value.trim() }));
    const wrap = h('div', { class: 'lk' }, inp);
    if (c.kind === 'web') wrap.append(h('a', { class: 'btnlink', href: c.href, target: '_blank', rel: 'noopener noreferrer', title: c.href }, 'Open'));
    // No target here: a desktop link must stay in this tab so Windows opens the app without a blank tab.
    else if (c.kind === 'desktop') wrap.append(h('a', { class: 'btnlink', href: c.href, title: 'Open in the desktop app' }, 'Open in app'));
    else if (c.kind === 'local') {
      const b = h('button', { class: 'warn', title: c.msg }, 'Copy path');
      b.addEventListener('click', async () => {
        const ok = await copyText(r.link);
        toast(ok ? 'Path copied. A browser cannot open a file on your computer, so paste it into Explorer or Finder.' : 'Could not copy. Select the path and press Ctrl+C.', ok ? 'ok' : 'err');
      });
      wrap.append(b);
    } else if (c.kind) wrap.append(h('span', { class: 'warnb', title: c.msg }, '⚠'));
    return wrap;
  };
  // A notes row: tick, code, title, own 1-10 rating, link, and a + that adds a row under it.
  const row = (n, depth = 0) => {
    const r = rec[n.id] || {}, fl = (r.flags || []).map(id => flags.find(f => f.id === id)).filter(Boolean);
    const cb = h('input', { type: 'checkbox', 'aria-label': 'Notes made: ' + nodeTitle(n) }); cb.checked = done(n.id);
    cb.addEventListener('change', () => saveRec(n.id, { done: cb.checked }));
    const top = h('div', { class: 'row ' + (n.status || 'core').toLowerCase(), 'data-nid': n.id, style: depth ? `margin-left:${depth * 16}px` : '', title: [n.tags, n.note].filter(Boolean).join(' | ') || nodeTitle(n) },
      cb, h('code', {}, nodeCode(n) || '–'),
      h('span', { class: 'nm' }, nodeTitle(n), n.ref ? h('span', { class: 'mut', style: 'font-size:11px' }, '  ' + n.ref) : null,
        fl.map(f => h('span', { class: 'fl', style: `background:${f.color}` }, f.name)), h('span', { class: 'badge' }, n.status)),
      linkCell(n, r),
      h('button', { title: 'Add a subtopic under this row', onclick: () => { S.add = { kind: 'file', parent: n.id }; draw(); } }, '+'),
      h('button', { title: 'Comment, flags, status, title', onclick: () => { S.open.has(n.id) ? S.open.delete(n.id) : S.open.add(n.id); draw(); } }, '✎'),
      h('button', { title: 'Remove', onclick: () => remove(n) }, '✕'));
    const out = [top];
    if (S.add && S.add.parent === n.id) out.push(addForm('file', n.id));
    if (S.open.has(n.id)) {
      const ta = h('textarea', { placeholder: 'Comment', 'aria-label': 'Comment' }, r.comment || ''); let t;
      ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => saveQuiet(n.id, { comment: ta.value }), 500); });
      ta.addEventListener('change', () => saveQuiet(n.id, { comment: ta.value }));
      const sel = h('select', {}, STATUSES.map(s => h('option', { value: s, selected: s === n.status }, s)));
      sel.addEventListener('change', () => putNode({ ...n, status: sel.value }, 'status'));
      const fls = flags.map(f => {
        const c = h('input', { type: 'checkbox' }); c.checked = (r.flags || []).includes(f.id);
        c.addEventListener('change', () => saveRec(n.id, { flags: c.checked ? [...(r.flags || []), f.id] : (r.flags || []).filter(x => x !== f.id) }));
        return h('label', {}, c, ' ', h('span', { class: 'fl', style: `background:${f.color};margin:0` }, f.name), ' ');
      });
      out.push(h('div', { class: 'ann' }, ta, h('div', {}, 'Flags: ', fls), h('div', { class: 'tool' }, 'Status: ', sel),
        nodeForm({ code: nodeCode(n), title: nodeTitle(n) }, v => saveNode(n, v), () => { S.open.delete(n.id); draw(); }, 'Code and title of this notes row.')));
    }
    return h('div', {}, ...out);
  };
  const renumber = () => {
    const ch = applyBlockCodes(nodes.filter(n => n.subject === S.subj), { force: true });
    if (!ch.length) { toast('Codes already follow the blocks.'); return; }
    if (!confirm(`Renumber ${ch.length} code(s) in ${S.subj}? Chapters become 1000, 2000 ...; subtopics 1100, 1200 ...; their own rows 1101, 1102 ... The sheet number stays in small text next to each title.`)) return;
    run(() => db.putMany('nodes', ch), 'renumber');
  };
  const hdr = (n, sibs, depth = 0) => {
    const kids = kidsNow(), fs = filesUnder(n.id, kids), p = progress(fs, done), i = sibs.findIndex(x => x.id === n.id);
    const addKind = n.kind === 'topic' ? 'group' : 'file', addLabel = n.kind === 'topic' ? '+ Group' : n.kind === 'group' ? '+ File' : '+ Sub';
    return h('div', { class: 'hdr ' + n.kind, style: depth ? `margin-left:${depth * 16}px` : '' },
      h('div', { class: 'hrow', 'data-nid': n.id }, h('code', { class: 'chip' }, nodeCode(n)), h('span', { class: 'ht' }, nodeTitle(n),
          n.ref ? h('span', { class: 'mut', style: 'font-size:11px;font-weight:400' }, '  ' + n.ref) : null),
        h('span', { class: 'hc' }, `${p.done}/${p.total} items`, tosLabel(n) ? h('span', { class: 'tos', title: 'Exam weight (TOS) from your syllabus sheet' }, ' · ' + tosLabel(n)) : ''),
        h('span', { class: 'hb' },
          h('button', { onclick: () => { S.add = { kind: addKind, parent: n.id }; draw(); }, title: addKind === 'group' ? 'Add a chapter' : 'Add a row under this one' }, addLabel),
          h('button', { onclick: () => move(n, sibs, -1), disabled: i <= 0, title: 'Move up' }, '↑'),
          h('button', { onclick: () => move(n, sibs, 1), disabled: i === sibs.length - 1, title: 'Move down' }, '↓'),
          h('button', { onclick: () => { S.edit = S.edit === n.id ? '' : n.id; draw(); }, title: 'Edit code and title' }, '✎'),
          h('button', { onclick: () => remove(n), title: 'Remove' }, '✕'))),
      S.edit === n.id ? nodeForm({ code: nodeCode(n), title: nodeTitle(n) }, v => { if (saveNode(n, v)) S.edit = ''; }, () => { S.edit = ''; draw(); }, 'Code and title of this row. Ticks, ratings, links and comments stay attached.') : null,
      S.add && S.add.parent === n.id ? addForm(S.add.kind, n.id) : null);
  };
  const draw = () => {
    const y = root.scrollTop; root.replaceChildren();
    const kids = kidsOf(nodes), roots = (kids.get('root:' + S.subj) || []).filter(n => n.kind === 'topic');
    const all = roots.flatMap(t => filesUnder(t.id, kids));
    const tot = progress(all, done), sub = subs.find(s => s.id === S.subj) || { id: S.subj, name: S.subj, targetDate: '' };
    const filtering = S.filter !== 'all' || S.flag;
    const vis = n => (S.reserved || n.status !== 'Reserved') && (S.filter === 'all' || (S.filter === 'done') === done(n.id)) && (!S.flag || ((rec[n.id] || {}).flags || []).includes(S.flag));
    const blk = activeBlock(blocks, localISO()), toEnd = blk ? daysTo(blk.to, localISO()) : null;
    const blkText = !blk ? 'No study blocks set' : blk.state === 'current'
      ? `${blk.name}: ${toEnd == null ? 'no end date' : toEnd < 0 ? 'block ended' : toEnd + ' day(s) left'}`
      : blk.state === 'upcoming' ? `${blk.name} starts in ${daysTo(blk.from, localISO())} day(s)` : `${blk.name} finished`;
    const sel = h('select', {}, [['all', 'All'], ['todo', 'Not done'], ['done', 'Done']].map(([v, l]) => h('option', { value: v, selected: v === S.filter }, l)));
    sel.addEventListener('change', () => { S.filter = sel.value; draw(); });
    const fsel = h('select', {}, h('option', { value: '' }, 'Any flag'), flags.map(f => h('option', { value: f.id, selected: f.id === S.flag }, f.name)));
    fsel.addEventListener('change', () => { S.flag = fsel.value; draw(); });
    const rs = h('input', { type: 'checkbox' }); rs.checked = S.reserved;
    rs.addEventListener('change', () => { S.reserved = rs.checked; draw(); });
    root.append(h('div', { class: 'tabs' }, SUBJECTS.map(id => h('button', { class: id === S.subj ? 'on' : '', onclick: () => { S.subj = curSubj = id; S.open.clear(); S.edit = ''; S.add = null; draw(); } }, id))),
      h('h1', {}, 'Syllabus: ' + S.subj),
      h('div', { class: 'panel' }, h('h2', {}, `Lecture notes made: ${tot.done} of ${tot.total} (${tot.pct}%)`), bar(tot),
        h('div', { class: 'tool' }, h('span', { class: 'blockchip' }, blkText), h('a', { class: 'btnlink', href: '#/settings' }, 'Change blocks'),
          hint('Coverage only: it does not measure understanding. Counts Core, Visitor and Gap files; Optional and Reserved are not counted.'))),
      h('div', { class: 'tool' }, 'Show:', sel, fsel, h('label', {}, rs, ' include reserved'),
        h('button', { onclick: () => { S.add = { kind: 'topic', parent: null }; draw(); } }, '+ Add topic'),
        h('button', { onclick: renumber, title: 'Re-derive every code from the current order' }, 'Renumber codes'),
        hint('Codes follow the chart-of-accounts blocks: 1000, 2000 ...; subtopics 1100, 1200 ...; their own rows 1101, 1102. The sheet number stays in small text. Press Renumber to re-derive at will.')),
      ...(S.add && !S.add.parent ? [addForm(S.add.kind, null)] : []));
    if (!roots.length) root.append(h('p', { class: 'mut' }, 'No topics yet. Click "+ Add topic" to start this subject.'));
    const leavesIn = n => filesUnder(n.id, kids);
    const shown = n => !filtering || leavesIn(n).some(vis);
    const render = (n, sibs, depth) => {
      const ch = kids.get(n.id) || [];
      if (!ch.length) {
        if (n.kind === 'topic') return hdr(n, sibs, depth);
        return n.kind === 'file' && vis(n) ? row(n, depth) : null;
      }
      if (n.kind !== 'topic' && !shown(n)) return null;
      const inner = ch.map(c => render(c, ch, depth + 1)).filter(Boolean);
      return h('div', {}, hdr(n, sibs, depth), ...inner);
    };
    for (const t of roots) root.append(render(t, roots, 0));
    root.append(importPanel(S.subj));
    root.scrollTop = y;
    if (S.hl) {
      const el = [...root.querySelectorAll('[data-nid]')].find(e => e.dataset.nid === S.hl);
      S.hl = '';
      history.replaceState(null, '', '#/syllabus');
      if (el) { if (el.scrollIntoView) el.scrollIntoView({ block: 'center' }); el.classList.add('hl'); setTimeout(() => el.classList.remove('hl'), 4000); }
    }
  };
  await load(); draw();
}

// Stage 4.1: visible CPALE catalog from the owner's Notes Reference workbook. The official TOS
// remains supporting mapping metadata; it never becomes a competing list or grouping tree.
export async function topics(root) {
  const S = { subj: curSubj, filter: 'all', q: '', newTitle: '', editId: '', editTitle: '', editCatalogId: '', openNote: '' };
  let nodes = [], rec = {}, flags = [];
  const load = async () => {
    nodes = await db.all('nodes');
    rec = Object.fromEntries((await db.all('progress')).map(x => [x.id, x]));
    flags = (await db.all('flags')).sort((a, b) => a.order - b.order);
  };
  const save = async (id, patch) => {
    const old = rec[id] || { id, done: false, link: '', comment: '', flags: [] };
    const next = { ...old, ...patch, updatedAt: new Date().toISOString() };
    await db.put('progress', next); rec[id] = next;
  };
  const saveTopicDetails = async (g, f) => {
    const title = S.editTitle.trim(), id = S.editCatalogId.trim();
    if (!title) { toast('Topic name cannot be blank.', 'err'); return; }
    if (!(g.temporaryId && id === g.catalogId) && !new RegExp(`^${S.subj}-[A-Za-z0-9.]+$`).test(id)) { toast(`Enter a number with the ${S.subj}- prefix, such as ${S.subj}-100.`, 'err'); return; }
    if (nodes.some(n => n.id !== f.id && n.catalogId === id)) { toast(`${id} is already assigned to another topic.`, 'err'); return; }
    if (nodes.some(n => n.id !== f.id && n.id !== g.id && n.id === id)) { toast(`${id} is already in use.`, 'err'); return; }
    const oldGroupId = g.id, oldFileId = f.id, newGroupId = `g:${S.subj}:catalog:${id}`;
    if (id !== g.catalogId && nodes.some(n => n.id === newGroupId && n.id !== oldGroupId)) { toast('That topic ID was used before; choose a different number.', 'err'); return; }
    const isTemporary = id.startsWith('tmp:');
    const group = { ...g, id: newGroupId, catalogId: id, code: id, name: title, temporaryId: isTemporary };
    const leaf = { ...f, id, parent: newGroupId, catalogId: id, code: id, name: title, temporaryId: isTemporary };
    if (id !== g.catalogId) {
      const prog = rec[oldFileId];
      if (prog) { await db.put('progress', { ...prog, id }); await db.del('progress', oldFileId); }
      for (const r of (await db.all('assessmentRows')).filter(x => x.groupId === oldGroupId)) {
        const next = { ...r, id: `${r.assessmentId}|${newGroupId}`, groupId: newGroupId };
        await db.put('assessmentRows', next); await db.del('assessmentRows', r.id);
      }
      for (const s of (await db.all('screenings')).filter(x => x.groupId === oldGroupId)) {
        const next = { ...s, id: `${s.roundId}|${newGroupId}`, groupId: newGroupId };
        await db.put('screenings', next); await db.del('screenings', s.id);
      }
      for (const s of await db.all('sessions')) if (s.gid === oldGroupId) await db.put('sessions', { ...s, gid: newGroupId });
      for (const p of await db.all('plan')) if (p.gid === oldGroupId) {
        const next = { ...p, id: String(p.id).replace(oldGroupId, newGroupId), gid: newGroupId };
        await db.put('plan', next); await db.del('plan', p.id);
      }
      for (const store of ['tasks', 'coursework']) for (const item of await db.all(store)) {
        const next = { ...item };
        for (const key of ['gid', 'groupId', 'topicGroupId']) if (next[key] === oldGroupId) next[key] = newGroupId;
        for (const key of ['topicId', 'nodeId']) if (next[key] === oldFileId) next[key] = id;
        if (JSON.stringify(next) !== JSON.stringify(item)) await db.put(store, next);
      }
      const timer = await db.get('settings', 'timer');
      if (timer && timer.gid === oldGroupId) await db.put('settings', { ...timer, gid: newGroupId });
    }
    await db.putMany('nodes', [group, leaf]);
    if (id !== g.catalogId) { await db.del('nodes', oldGroupId); await db.del('nodes', oldFileId); }
    S.editId = ''; await load(); toast('Topic details saved.'); draw();
  };
  const removeTopic = async (g, f) => {
    if (!confirm(`Remove ${g.catalogId} · ${g.name} from the active topic list? Saved records remain attached, and you can restore it in Settings > Recently removed.`)) return;
    const now = new Date().toISOString();
    await db.putMany('nodes', [{ ...g, removedAt: now, removedBy: g.id }, { ...f, removedAt: now, removedBy: g.id }]);
    await load(); toast('Topic removed. You can restore it in Settings.'); draw();
  };
  const addTemporary = async () => {
    const title = S.newTitle.trim(); if (!title) { toast('Enter a topic title first.', 'err'); return; }
    const temp = `tmp:${S.subj}:${Date.now().toString(36)}`, rootId = `t:${S.subj}:notes`, groupId = `g:${S.subj}:catalog:${temp}`;
    const siblings = nodes.filter(n => n.kind === 'group' && n.subject === S.subj && n.catalogId && !n.removedAt);
    const order = Math.max(-1, ...siblings.map(n => n.order)) + 1;
    const common = { catalogId: temp, sourceSheet: S.subj, sourceRow: order, tosSections: '', sectionWeights: '', weightHandling: 'Unmapped new topic', topicWeight: null, pdfPages: '', mappingDecision: 'New in-app topic' };
    await db.putMany('nodes', [
      { id: groupId, subject: S.subj, kind: 'group', parent: rootId, code: temp, name: title, order, status: '', tags: '', note: '', removedAt: null, temporaryId: true, ...common },
      { id: temp, subject: S.subj, kind: 'file', parent: groupId, code: temp, name: title, order: 0, status: 'Core', tags: '', note: '', removedAt: null, temporaryId: true, ...common }
    ]);
    S.newTitle = ''; await load(); draw();
  };
  const commitTemporary = async g => {
    const prefix = `${S.subj}-`, used = new Set(nodes.filter(n => n.subject === S.subj && n.catalogId).map(n => n.catalogId));
    const max = Math.max(0, ...[...used].map(id => id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length)) ? Number(id.slice(prefix.length)) : 0));
    let number = max ? max + 10 : 10; while (used.has(prefix + number)) number += 10;
    const id = prefix + number, oldFileId = g.catalogId, oldGroupId = g.id, file = nodes.find(n => n.id === oldFileId);
    if (!file) return;
    const group = { ...g, id: `g:${S.subj}:catalog:${id}`, catalogId: id, code: id, temporaryId: false };
    const leaf = { ...file, id, parent: group.id, catalogId: id, code: id, temporaryId: false };
    const prog = rec[oldFileId]; if (prog) { await db.put('progress', { ...prog, id }); await db.del('progress', oldFileId); }
    const rows = (await db.all('assessmentRows')).filter(x => x.groupId === oldGroupId);
    for (const r of rows) { const next = { ...r, id: `${r.assessmentId}|${group.id}`, groupId: group.id }; await db.put('assessmentRows', next); await db.del('assessmentRows', r.id); }
    for (const s of (await db.all('screenings')).filter(x => x.groupId === oldGroupId)) { const next = { ...s, id: `${s.roundId}|${group.id}`, groupId: group.id }; await db.put('screenings', next); await db.del('screenings', s.id); }
    for (const s of await db.all('sessions')) if (s.gid === oldGroupId) await db.put('sessions', { ...s, gid: group.id });
    for (const p of await db.all('plan')) if (p.gid === oldGroupId) { const next = { ...p, id: `p:${p.date}:${p.subject}:${group.id}`, gid: group.id }; await db.put('plan', next); await db.del('plan', p.id); }
    for (const store of ['tasks', 'coursework']) for (const item of await db.all(store)) {
      const next = { ...item };
      for (const key of ['gid', 'groupId', 'topicGroupId']) if (next[key] === oldGroupId) next[key] = group.id;
      for (const key of ['topicId', 'nodeId']) if (next[key] === oldFileId) next[key] = id;
      if (JSON.stringify(next) !== JSON.stringify(item)) await db.put(store, next);
    }
    const timer = await db.get('settings', 'timer'); if (timer && timer.gid === oldGroupId) await db.put('settings', { ...timer, gid: group.id });
    await db.putMany('nodes', [group, leaf]); await db.del('nodes', oldGroupId); await db.del('nodes', oldFileId);
    await load(); toast(`${id} assigned. Its TOS mapping is blank until reviewed.`); draw();
  };
  const rows = () => nodes.filter(n => n.kind === 'group' && n.subject === S.subj && n.catalogId && !n.removedAt)
    .sort((a, b) => a.order - b.order).map(g => ({ g, f: nodes.find(n => n.id === g.catalogId && !n.removedAt), p: rec[g.catalogId] || {} })).filter(x => x.f);
  const draw = () => {
    root.replaceChildren();
    const all = rows(), q = S.q.trim().toLowerCase();
    const shown = all.filter(({ g, f, p }) => (S.filter === 'all' || !!p.done === (S.filter === 'done')) &&
      (!q || `${g.code} ${g.name} ${g.tosSections}`.toLowerCase().includes(q)));
    const count = all.filter(x => x.p.done).length;
    const subj = SUBJECTS.find(x => x === S.subj);
    const search = h('input', { type: 'search', value: S.q, placeholder: 'Find a note topic', 'aria-label': 'Find a note topic' });
    search.addEventListener('input', () => { const value = search.value, caret = search.selectionStart; S.q = value; draw(); const next = root.querySelector('input[type="search"]'); next?.focus(); next?.setSelectionRange(caret, caret); });
    const select = h('select', {}, [['all', 'All topics'], ['todo', 'Notes not made'], ['done', 'Notes made']].map(([v, l]) => h('option', { value: v, selected: S.filter === v }, l)));
    select.addEventListener('change', () => { S.filter = select.value; draw(); });
    root.append(h('div', { class: 'tabs' }, SUBJECTS.map(id => h('button', { class: id === S.subj ? 'on' : '', onclick: () => { S.subj = curSubj = id; draw(); } }, id))),
      h('h1', {}, 'Topics: ' + subj),
      h('section', { class: 'panel' }, h('h2', {}, `Lecture notes made: ${count} of ${all.length} (${all.length ? Math.round(count * 100 / all.length) : 0}%)`),
        h('div', { class: 'tool' }, select, search,
          h('input', { type: 'text', value: S.newTitle, placeholder: 'Add a topic', 'aria-label': 'New topic title', oninput: e => { S.newTitle = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') addTemporary().catch(x => report(x, 'add temporary topic')); } }),
          h('button', { onclick: () => addTemporary().catch(x => report(x, 'add temporary topic')) }, '+ Add topic'))),
      h('div', { class: 'table-scroll' }, h('table', { class: 'topic-table' },
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col', style: 'width:26px' }, h('span', { class: 'mut' }, '\u2713')),
          h('th', { scope: 'col' }, 'ID'), h('th', { scope: 'col' }, 'Topic'),
          h('th', { scope: 'col' }, 'Official weight'), h('th', { scope: 'col' }, 'Notes or file link'),
          h('th', { scope: 'col' }, ''))),
        h('tbody', {}, ...shown.flatMap(({ g, f, p }) => {
          const tick = h('input', { type: 'checkbox', checked: !!p.done, 'aria-label': 'Notes made: ' + g.name });
          tick.addEventListener('change', async () => { try { await save(f.id, { done: tick.checked }); draw(); } catch (e) { report(e, 'save topic coverage'); } });
          const input = h('input', { type: 'text', class: 'link', placeholder: 'Notes or file link', value: p.link || '', 'aria-label': 'Notes or file link: ' + g.name });
          input.addEventListener('change', async () => { try { await save(f.id, { link: input.value.trim() }); draw(); } catch (e) { report(e, 'save topic link'); } });
          const link = h('div', { class: 'lk' }, input), lc = classifyLink(p.link || '');
          if (lc.kind === 'web') link.append(h('a', { class: 'btnlink', href: lc.href, target: '_blank', rel: 'noopener noreferrer' }, 'Open'));
          else if (lc.kind === 'desktop') link.append(h('a', { class: 'btnlink', href: lc.href, title: 'Open in the desktop app' }, 'Open in app'));
          else if (lc.kind === 'local') { const b = h('button', { class: 'warn', title: lc.msg }, 'Copy path'); b.addEventListener('click', async () => { const copied = await copyText(p.link); toast(copied ? 'Path copied. Paste it into Explorer or Finder.' : 'Could not copy the path.', copied ? 'ok' : 'err'); }); link.append(b); }
          const sections = String(g.tosSections || '').split(/\s*\|\s*/).filter(Boolean), weights = String(g.sectionWeights || '').split(/\s*\|\s*/).filter(Boolean);
          const tags = sections.map((s, i) => h('span', { class: 'tos', title: `${s} \u00b7 official TOS section weight${weights[i] ? ': ' + weights[i] : ''}` }, `${s.split(':')[0]}${weights[i] ? ' ' + weights[i] : ''}`));
          const weightMode = /merged/i.test(g.weightHandling) ? 'MERGE' : /average/i.test(g.weightHandling) ? 'AVERAGE' : '';
          const comment = h('textarea', { rows: 2, placeholder: 'Your written notes or comments', 'aria-label': 'Written notes: ' + g.name }, p.comment || '');
          let timer; comment.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => save(f.id, { comment: comment.value }).catch(x => report(x, 'save topic note')), 400); });
          const details = h('div', { class: 'topic-notes' }, comment,
            h('div', { class: 'tool' }, 'Flags: ', ...flags.map(flag => { const cb = h('input', { type: 'checkbox', checked: (p.flags || []).includes(flag.id), 'aria-label': flag.name }); cb.addEventListener('change', () => { const current = rec[f.id] || p, currentFlags = current.flags || []; save(f.id, { flags: cb.checked ? [...currentFlags, flag.id] : currentFlags.filter(x => x !== flag.id) }).catch(x => report(x, 'save topic flag')); }); return h('label', {}, cb, ' ', flag.name); })));
          const editing = S.editId === g.id;
          const editor = editing ? h('div', { class: 'topic-edit' },
            h('label', {}, 'Topic ID', h('input', { type: 'text', value: S.editCatalogId, oninput: e => { S.editCatalogId = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') saveTopicDetails(g, f).catch(x => report(x, 'edit topic')); } })),
            h('label', {}, 'Topic name', h('input', { type: 'text', value: S.editTitle, oninput: e => { S.editTitle = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') saveTopicDetails(g, f).catch(x => report(x, 'edit topic')); } })),
            h('button', { onclick: () => saveTopicDetails(g, f).catch(x => report(x, 'edit topic')) }, 'Save'),
            h('button', { onclick: () => { S.editId = ''; draw(); } }, 'Cancel')) : null;
          const open = S.openNote === g.id;
          const row = h('tr', { class: p.done ? 'topic-row done' : 'topic-row' },
            h('td', { class: 'c' }, tick),
            h('td', {}, h('code', {}, g.catalogId)),
            h('td', {}, h('b', {}, g.name)),
            h('td', {}, ...tags, g.topicWeight != null ? h('span', { class: 'tos', title: `${g.weightHandling || ''}${g.pdfPages ? ' \u00b7 BOA PDF page ' + g.pdfPages : ''}` }, `Note ${(+g.topicWeight * 100).toFixed(2)}%${weightMode ? ' ' + weightMode : ''}`) : h('span', { class: 'mut' }, '\u2014')),
            h('td', {}, link),
            h('td', { class: 'topic-actions' },
              h('a', { class: 'btnlink', href: '#/reader?topic=' + encodeURIComponent(f.id), title: 'Read the notes in the app' }, 'Read'),
              h('button', { class: open ? 'on' : '', title: 'Written notes and flags', onclick: () => { S.openNote = open ? '' : g.id; draw(); } }, 'Notes'),
              h('button', { onclick: () => { S.editId = g.id; S.editTitle = g.name; S.editCatalogId = g.catalogId; draw(); } }, 'Edit'),
              h('button', { onclick: () => removeTopic(g, f).catch(x => report(x, 'remove topic')) }, 'Remove'),
              g.temporaryId ? h('button', { onclick: () => commitTemporary(g).catch(x => report(x, 'assign topic ID')) }, 'Assign ID') : null));
          return (open || editing) ? [row, h('tr', { class: 'topic-extra' }, h('td', { colspan: 6 }, editor, details))] : [row];
        })))));
    if (!shown.length) root.append(h('p', { class: 'mut' }, all.length ? 'No topics match this filter.' : 'No topics are available for this subject.'));
  };
  await load(); draw();
}

export async function settings(root) {
  const meta = Object.fromEntries((await db.all('meta')).map(m => [m.key, m.value]));
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
  const logs = (await db.all('errorLog')).reverse(), flags = (await db.all('flags')).sort((a, b) => a.order - b.order), nodes = await db.all('nodes');
  const cfgA = await db.analyticsCfg(), types = await db.assessTypes(), cats = await db.errCats(), goneAs = (await db.all('assessments')).filter(a => a.removedAt);
  const cfg = await db.screenCfg(), goneRounds = (await db.all('rounds')).filter(r => r.removedAt);
  const again = async () => { root.replaceChildren(); await settings(root); };
  const guard = fn => async () => { try { await fn(); await again(); } catch (e) { report(e, 'settings'); } };
  const doExport = async () => {
    try {
      const b = new Blob([JSON.stringify(await db.exportAll(), null, 2)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(b), download: `cpale-tracker-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.append(a); a.click(); a.remove(); await db.markBackup(); toast('Exported');
    } catch (e) { report(e, 'export'); }
  };
  const flagRow = f => {
    const nm = h('input', { type: 'text', value: f.name, 'aria-label': 'Flag name' }), co = h('input', { type: 'color', value: f.color, 'aria-label': 'Flag color' });
    const save = guard(() => db.put('flags', { ...f, name: nm.value.trim() || f.name, color: co.value }));
    nm.addEventListener('change', save); co.addEventListener('change', save);
    return h('div', { class: 'tool' }, nm, co, h('button', { onclick: guard(async () => { if (confirm(`Delete flag "${f.name}"? It will disappear from all files.`)) await db.del('flags', f.id); }) }, 'Delete'));
  };
  const gone = nodes.filter(n => n.removedAt && n.removedBy === n.id);
  const goneRow = n => {
    const part = nodes.filter(x => x.removedBy === n.id), parentOk = !n.parent || nodes.some(x => x.id === n.parent && !x.removedAt);
    return h('tr', {}, h('td', {}, `${n.subject} ${n.kind}: ${n.name}`), h('td', {}, part.length > 1 ? `+${part.length - 1} inside` : ''), h('td', {}, n.removedAt.slice(0, 10)),
      h('td', {}, parentOk ? h('button', { onclick: guard(() => db.putMany('nodes', restore(nodes, n.id))) }, 'Restore') : h('span', { class: 'mut' }, 'restore parent first'), ' ',
        h('button', { onclick: guard(async () => { if (confirm(`Permanently delete "${n.name}"${part.length > 1 ? ` and ${part.length - 1} item(s) inside` : ''}, with their ticks and comments? This cannot be undone.`)) for (const x of part) { await db.del('nodes', x.id); await db.del('progress', x.id); } }) }, 'Delete permanently')));
  };
  const listEd = (title, key, items) => h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, title),
    items.map(it => {
      const i = h('input', { type: 'text', value: it.name, 'aria-label': title });
      i.addEventListener('change', guard(async () => { const n = i.value.trim(); if (n) await db.put('settings', { key, value: items.map(x => x.id === it.id ? { ...x, name: n } : x) }); }));
      return h('div', { class: 'tool' }, i, h('button', { onclick: guard(async () => { if (items.length > 1 && confirm(`Delete "${it.name}"? Existing entries keep their data but show it as removed.`)) await db.put('settings', { key, value: items.filter(x => x.id !== it.id) }); }) }, 'Delete'));
    }),
    h('button', { onclick: guard(async () => { const v = ask('New name'); if (v) await db.put('settings', { key, value: [...items, { id: key[0] + Date.now().toString(36), name: v }] }); }) }, '+ Add'));
  const asRow = a => h('tr', {}, h('td', {}, `${a.subject} assessment: ${a.name} (${a.date})`), h('td', {}, (a.removedAt || '').slice(0, 10)),
    h('td', {}, h('button', { onclick: guard(() => db.put('assessments', { ...a, removedAt: null })) }, 'Restore'), ' ',
      h('button', { onclick: guard(async () => { if (confirm(`Permanently delete "${a.name}" and its breakdown? This cannot be undone.`)) await db.purgeAssessment(a.id); }) }, 'Delete permanently')));
  const aRow = (label, key, min, max, int) => {
    const i = h('input', { type: 'number', min, max, step: int ? 1 : 'any', value: cfgA[key], style: 'width:80px' });
    i.addEventListener('change', guard(async () => {
      const v = Number(i.value);
      if (!Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) { toast(`${label}: enter a ${int ? 'whole ' : ''}number from ${min} to ${max}.`, 'err'); return; }
      await db.put('settings', { key: 'analytics', ...cfgA, [key]: v });
    }));
    return h('div', { class: 'tool' }, label, i);
  };
  const cutRow = (label, key, min, max) => {
    const i = h('input', { type: 'number', min, max, value: cfg[key], style: 'width:80px' });
    i.addEventListener('change', guard(async () => {
      const n = { ...cfg, [key]: Number(i.value) };
      if (!Number.isFinite(n[key]) || n[key] < min || n[key] > max || n.weakBelow >= n.strongFrom || !Number.isInteger(n.minQ)) { toast('Invalid value. Weak must be below Strong, and the minimum must be a whole number of at least 1.', 'err'); return; }
      await db.put('settings', { key: 'screening', ...n });
    }));
    return h('div', { class: 'tool' }, label, i);
  };
  const roundRow = r => h('tr', {}, h('td', {}, `${r.subject} round: ${r.name} (${r.date})`), h('td', {}, (r.removedAt || '').slice(0, 10)),
    h('td', {}, h('button', { onclick: guard(() => db.put('rounds', { ...r, removedAt: null })) }, 'Restore'), ' ',
      h('button', { onclick: guard(async () => { if (confirm(`Permanently delete round "${r.name}" and its scores? This cannot be undone.`)) { for (const s of (await db.all('screenings')).filter(s => s.roundId === r.id)) await db.del('screenings', s.id); await db.del('rounds', r.id); } }) }, 'Delete permanently')));
  // E8: the four study blocks. Dates start empty, so the app behaves exactly as before until set.
  const blocks = await db.blocksCfg();
  const goals = await db.goalsCfg();
  const goalRow = s => {
    const i = h('input', { type: 'number', min: 0, max: 10000, value: goals[s] || 0, style: 'width:80px' });
    i.addEventListener('change', guard(async () => { const v = Number(i.value); if (!Number.isFinite(v) || v < 0 || v > 10000) { toast('Enter minutes from 0 to 10000.', 'err'); return; } const next = { ...goals, [s]: v }; await db.put('settings', { key: 'goals', value: next }); }));
    return h('div', { class: 'tool' }, s, i, h('span', { class: 'mut' }, ' min/week'));
  };
  const goalsPanel = h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Study goals (weekly minutes per subject)'),
    ...SUBJECTS.map(goalRow),
    h('div', { class: 'mut' }, 'Used as a reference on the Analytics study-time panel. 0 = no goal.'));
  const blockRow = b => {
    const nm = h('input', { type: 'text', value: b.name, 'aria-label': 'Block name', style: 'width:150px' });
    const fr = h('input', { type: 'date', value: b.from || '', 'aria-label': b.name + ' starts' });
    const to = h('input', { type: 'date', value: b.to || '', 'aria-label': b.name + ' ends' });
    const save = guard(async () => {
      const next = blocks.map(x => x.id === b.id ? { ...x, name: nm.value.trim() || x.name, from: fr.value, to: to.value } : x);
      const v = validateBlocks(next);
      if (!v.ok) { toast(v.msg, 'err'); return; }
      await db.put('settings', { key: 'blocks', value: next });
    });
    nm.addEventListener('change', save); fr.addEventListener('change', save); to.addEventListener('change', save);
    return h('div', { class: 'tool' }, nm, fr, h('span', { class: 'mut' }, 'to'), to,
      h('button', { onclick: guard(async () => { if (!confirm(`Remove block "${b.name}"?`)) return; const next = blocks.filter(x => x.id !== b.id); await db.put('settings', { key: 'blocks', value: next }); }) }, '×'));
  };
  const addBlock = guard(async () => {
    const next = [...blocks, { id: 'b' + Date.now().toString(36), name: 'New block', from: '', to: '' }];
    await db.put('settings', { key: 'blocks', value: next });
  });
  const blocksPanel = h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Study blocks'),
    h('div', { class: 'mut' }, 'Phases of your review year. The block containing today is shown on the Command Center and above the syllabus. Leave a date empty to ignore one. Add or remove blocks as your plan changes; nothing is forced.'),
    blocks.map(blockRow),
    h('div', { class: 'tool' }, h('button', { onclick: addBlock }, '+ Add block')));
  // Stage 4.3: the note reader keeps its key on this device only.
  const aiStored = (await db.get('settings', KEY_SETTING)) || {}, ai = aiCfg(aiStored);
  const docUse = await docsUsage(), docList = await liveDocs();
  const keyIn = h('input', { type: 'password', value: ai.apiKey, placeholder: 'Paste your Gemini API key', 'aria-label': 'Gemini API key', autocomplete: 'off', style: 'width:280px' });
  const modelIn = h('input', { type: 'text', value: ai.model, 'aria-label': 'Gemini model', style: 'width:190px' });
  const saveAi = guard(async () => { await db.put('settings', { key: KEY_SETTING, apiKey: keyIn.value.trim(), model: modelIn.value.trim() || DEFAULT_MODEL, calls: ai.calls }); });
  const docsPanel = h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Documents and AI compare'),
    h('div', { class: 'mut' }, 'The key stays in this browser only. It is not in a backup, the ZIP or the repo. Compare sends only your recall answer and the passages you tick.'),
    h('div', { class: 'tool' }, h('label', {}, 'Gemini key'), keyIn, h('button', { onclick: saveAi }, 'Save key'),
      ai.apiKey ? h('button', { onclick: guard(async () => { if (confirm('Remove the Gemini key from this device?')) await db.put('settings', { key: KEY_SETTING, apiKey: '', model: ai.model, calls: ai.calls }); }) }, 'Remove key') : null),
    h('div', { class: 'tool' }, h('label', {}, 'Model'), modelIn, h('button', { onclick: saveAi }, 'Save model'), h('span', { class: 'mut' }, 'Suggested: ' + SUGGESTED_MODELS.join(', '))),
    h('div', { class: 'mut' }, `Calls today: ${ai.calls.date === todayISO() ? ai.calls.count : 0}`),
    h('h2', { style: 'margin-top:12px' }, `Note documents (${docList.length})`),
    h('div', { class: 'mut' }, `Using ${docUse.text} on this device. Copies are kept for offline reading and are not included in the JSON backup.`),
    h('div', { class: 'mut' }, 'Testbank questions and quiz runs are in the JSON backup. The test files they came from are not.'),
    docList.length ? h('table', {}, docList.map(d => h('tr', {},
      h('td', {}, d.name), h('td', {}, d.subject || ''), h('td', {}, fmtSize(d.size)),
      h('td', {}, h('a', { class: 'btnlink', href: '#/reader?doc=' + encodeURIComponent(d.id) }, 'Open'), ' ',
        h('button', { onclick: guard(async () => { if (confirm(`Remove "${d.name}" from this device? The file on your computer is not touched.`)) await removeDoc(d.id); }) }, 'Remove')))))
      : h('div', { class: 'mut' }, 'No documents yet. Add one from an INTEG topic: Tracker > Notes.'));
  const examDate = ((await db.get('settings', 'exam')) || {}).date || '';
  const examIn = h('input', { type: 'date', value: examDate, 'aria-label': 'CPALE exam date' });
  examIn.addEventListener('change', guard(async () => { if (examIn.value && !isDate(examIn.value)) { toast('Enter a valid exam date.', 'err'); return; } await db.put('settings', { key: 'exam', date: examIn.value }); }));
  const examPanel = h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'CPALE exam date'),
    h('div', { class: 'tool' }, h('label', {}, 'Exam date', examIn)),
    h('div', { class: 'mut' }, 'Drives the countdown on the Command Center and the Calendar.'));
  root.append(h('h1', {}, 'Settings'),
    h('div', { class: 'panel' }, h('h2', {}, 'Storage'),
      h('div', {}, `App version: ${APP_VERSION}`), h('div', {}, `Database schema version: ${meta.schemaVersion ?? '?'}`),
      h('div', {}, `Persistent storage: ${persisted ? 'granted' : 'not granted (the browser may still clear data; export backups regularly)'}`),
      h('div', { class: 'tool' }, h('button', { onclick: doExport }, 'Export data to JSON'), h('span', { class: 'mut' }, 'Full backup. Restore, CSV exports and reset are under Data Management.'))),
    blocksPanel,
    examPanel,
    goalsPanel,
    pwaPanel(),
    docsPanel,
    h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Flags'), flags.map(flagRow),
      h('button', { onclick: guard(async () => { const v = ask('New flag name'); if (v) await db.put('flags', { id: 'f' + Date.now().toString(36), name: v, color: '#8b949e', order: flags.length }); }) }, '+ Add flag')),
    h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, `Recently removed (${gone.length})`),
      gone.length ? h('table', {}, gone.map(goneRow)) : h('div', { class: 'mut' }, 'Nothing removed.')),
    listEd('Error categories', 'errCats', cats),
    h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, `Removed assessments (${goneAs.length})`),
      goneAs.length ? h('table', {}, goneAs.map(asRow)) : h('div', { class: 'mut' }, 'Nothing removed.')),
    h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Analytics settings'), aRow('Fade half-life (days)', 'halfLifeDays', 1, 3650, false), aRow('Repeat attempt weight (0 to 1)', 'repeatFactor', 0, 1, false),
      aRow('Mastered: minimum questions', 'masteryQ', 1, 10000, true), aRow('Mastered: minimum separate assessments', 'masteryA', 1, 1000, true), aRow('Retention gap (days)', 'retentionDays', 1, 3650, true), aRow('Retention: minimum questions per result', 'retentionMinQ', 1, 10000, true), aRow('Recent window (days)', 'recentDays', 1, 3650, true)),
    h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Rate cut-offs'),
      cutRow('Weak below (%)', 'weakBelow', 1, 100), cutRow('Strong from (%)', 'strongFrom', 1, 100), cutRow('Minimum questions for a reliable score', 'minQ', 1, 1000)),
    h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, `Removed rating rounds (${goneRounds.length})`),
      goneRounds.length ? h('table', {}, goneRounds.map(roundRow)) : h('div', { class: 'mut' }, 'Nothing removed.')),
    h('div', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, `Error log (${logs.length})`),
      h('div', { class: 'tool' }, h('button', { onclick: guard(async () => { if (confirm('Clear the error log? This cannot be undone.')) await db.clear('errorLog'); }) }, 'Clear log'),
        h('button', { onclick: () => setTimeout(() => { throw new Error('Test error (deliberate)'); }) }, 'Trigger test error')),
      logs.length ? h('table', {}, logs.map(l => h('tr', {}, h('td', {}, l.ts.replace('T', ' ').slice(0, 19)), h('td', {}, l.message), h('td', { class: 'mut' }, l.ctx)))) : h('div', { class: 'mut' }, 'No errors logged.')));
}
