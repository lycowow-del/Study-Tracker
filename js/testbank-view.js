// Testbank: import a test file, review the questions, build a quiz, and see past runs.
// The local mode reads the text on this device only. The AI mode sends one part of the text at
// a time to Gemini, with your key, and only after you press Send.
import * as db from './db.js';
import { h, toast } from './ui.js';
import { SUBJECTS } from './model.js';
import { fmtSize } from './doc-text.js';
import { questionsFromText, markDuplicates, parseChoices, typeOfChoices, topicCounts } from './testbank-text.js';
import { chunkText, buildExtractPrompt, parseExtract } from './testbank-ai.js';
import { readTestFile } from './testbank-files.js';
import {
  acceptImport, listFiles, listQuestions, removeFile, listSets, saveSets,
  quizCfg, saveQuizCfg, listRuns, putRun, newRunId
} from './testbank.js';
import { buildQuiz, newRun, scoreRun, wrongItems, filterPool, MIXES, TYPES } from './quiz.js';
import { buildExportModel, buildQuizHtml } from './testbank-export.js';
import { aiCfg, KEY_SETTING, generateJson, todayISO } from './gemini.js';

const fmtScore = x => x == null ? '–' : `${(+x).toFixed(0)}%`;

export async function testbankPage(root) {
  const S = {
    tab: 'library', subject: 'FAR', busy: false, msg: '', pick: null, local: null, stats: null,
    drafts: [], dupes: 0, confirmAI: false, progress: null, cancelled: false, ctrl: null, aiSkipped: 0,
    qSubject: 'FAR', qTopics: [], qType: '', qCount: 20, qMix: 'random', sets: [], runs: [], writeAssessments: false,
    selfOf: () => null, quizzed: new Set(), exportSrc: null, expImmediate: false, expAnswers: true
  };
  let files = [], questions = [], nodes = [], cfg = { writeAssessments: false };
  const load = async () => {
    files = await listFiles();
    questions = await listQuestions();
    nodes = await db.all('nodes');
    S.sets = await listSets();
    S.runs = await listRuns();
    cfg = await quizCfg();
    S.writeAssessments = cfg.writeAssessments;
    // The weakest mix uses your own 1-10 rating on a topic. It never uses the official weight.
    const self = new Map();
    for (const p of await db.all('progress')) if (Number(p && p.self) >= 1) self.set(p.id, Number(p.self));
    S.selfOf = id => self.get(id) ?? null;
    const seen = new Set();
    for (const r of S.runs) for (const it of r.items || []) seen.add(it.questionId);
    S.quizzed = seen;
  };
  const draw = () => { root.replaceChildren(...build()); };
  const topicsOf = subject => nodes.filter(n => n.kind === 'group' && n.subject === subject && n.catalogId && !n.removedAt)
    .sort((a, b) => Number(a.order) - Number(b.order)).map(n => ({ id: n.id, label: `${n.catalogId} · ${n.name}` }));

  // ---------- HTML export ----------
  const exportTopics = () => nodes.filter(n => n.kind === 'group' && n.catalogId && !n.removedAt)
    .map(n => ({ id: n.id, code: n.catalogId, name: n.name }));
  const slug = s => String(s || 'quiz').replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'quiz';
  const downloadHtml = (name, text) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/html;charset=utf-8' }));
    const a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
  };
  const openExport = (kind, payload, title) => { S.exportSrc = { kind, payload, title }; S.expImmediate = false; S.expAnswers = true; draw(); };
  const doExport = () => {
    const src = S.exportSrc;
    if (!src) return;
    const items = src.kind === 'run' ? (src.payload.items || [])
      : buildQuiz(questions, src.payload, { selfOf: S.selfOf, quizzed: S.quizzed }).items;
    const model = buildExportModel({
      title: src.title, subject: src.payload.subject, topics: exportTopics(), items,
      answers: S.expAnswers, immediate: S.expImmediate
    });
    if (!model.items.length) { toast('No question can go in the file. Add an answer, or untick "Include answers".', 'err'); return; }
    downloadHtml(`${slug(src.title)}.html`, buildQuizHtml(model));
    toast(`Quiz downloaded as one HTML file.${model.dropped ? ` ${model.dropped} question(s) without an answer left out.` : ''}`);
    S.exportSrc = null; draw();
  };
  const exportPanel = () => {
    if (!S.exportSrc) return null;
    const src = S.exportSrc;
    const imm = h('input', { type: 'checkbox' }); imm.checked = S.expImmediate;
    imm.addEventListener('change', () => { S.expImmediate = imm.checked; });
    const ans = h('input', { type: 'checkbox' }); ans.checked = S.expAnswers;
    ans.addEventListener('change', () => { S.expAnswers = ans.checked; });
    const count = src.kind === 'run' ? (src.payload.items || []).length
      : buildQuiz(questions, src.payload, { selfOf: S.selfOf, quizzed: S.quizzed }).items.length;
    return h('section', { class: 'panel', style: 'margin-bottom:10px' }, h('h2', {}, 'Export HTML quiz'),
      h('div', { class: 'mut' }, `${src.title} · ${count} question(s). One file. It needs no internet, no account and no key. It has no link back to Tickmark.`),
      h('div', { class: 'tool' }, h('label', {}, imm, ' Check each answer right away'), h('label', {}, ans, ' Include answers and explanations')),
      h('div', { class: 'tool' }, h('button', { class: 'btn-primary', onclick: doExport }, 'Download .html'),
        h('button', { onclick: () => { S.exportSrc = null; draw(); } }, 'Cancel')),
      h('div', { class: 'mut' }, 'With answers off, the file is a question sheet with no scoring. It does not send a result back to Tickmark.'));
  };
  const run = async (fn, what) => {
    try { await fn(); await load(); draw(); }
    catch (e) { toast(`Could not ${what}: ${(e && e.message) || e}`, 'err'); }
  };
  const resetImport = () => {
    S.pick = null; S.local = null; S.stats = null; S.drafts = []; S.dupes = 0;
    S.confirmAI = false; S.progress = null; S.cancelled = false; S.aiSkipped = 0; S.msg = '';
  };
  const bumpCalls = async () => {
    const now = aiCfg(await db.get('settings', KEY_SETTING)), today = todayISO();
    const calls = now.calls.date === today ? { date: today, count: now.calls.count + 1 } : { date: today, count: 1 };
    await db.put('settings', { key: KEY_SETTING, apiKey: now.apiKey, model: now.model, calls });
  };

  // ---------- import ----------
  const accept = async all => {
    const inScope = S.drafts.filter(d => all || d.keep);
    const unchecked = inScope.filter(d => d.aiAnswer && !d.checked).length;
    if (unchecked) { toast(`Check ${unchecked} AI answer(s) first, or untick them.`, 'err'); return; }
    const chosen = inScope.filter(d => d.stem.trim() && String(d.type === 'identification' ? d.answerText : d.answerKey).trim());
    if (!chosen.length) { toast('Tick at least one question that has an answer.', 'err'); return; }
    S.busy = true; draw();
    try {
      const r = await acceptImport({ name: S.pick.name, kind: S.pick.kind, size: S.pick.size, data: S.pick.data, subject: S.subject, words: S.stats.words, questions: chosen });
      toast(`${r.count} question(s) accepted into the bank.`);
      resetImport(); S.tab = 'library';
      await load(); S.busy = false; draw();
    } catch (e) { S.busy = false; toast((e && e.message) || String(e), 'err'); draw(); }
  };

  const filePicker = () => h('input', { type: 'file', accept: '.pdf,.docx', style: 'display:none', onchange: async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    S.busy = true; resetImport(); draw();
    try {
      const got = await readTestFile(f);
      const local = questionsFromText(got.text);
      S.pick = { name: f.name, kind: got.kind, size: f.size, data: got.data, pages: got.pages, text: got.text };
      S.local = local.questions;
      S.stats = local.stats;
    } catch (err) { S.msg = (err && err.message) || String(err); }
    S.busy = false; draw();
  } });

  const useLocal = () => {
    const marked = markDuplicates(S.local, questions.map(q => q.hash));
    S.drafts = marked.map(q => ({ ...q, subject: S.subject, topicIds: [], keep: !q.dup, edited: false }));
    S.dupes = S.drafts.filter(q => q.dup).length;
    S.msg = '';
    toast(`${S.drafts.length} question(s) ready to review. Nothing is saved yet.`);
    draw();
  };

  const runAI = async () => {
    const stored = aiCfg(await db.get('settings', KEY_SETTING));
    if (!stored.apiKey) { toast('Add your Gemini key in Settings first.', 'err'); return; }
    const chunks = chunkText(S.pick.text);
    if (!chunks.length) { toast('There is no text to send.', 'err'); return; }
    S.confirmAI = false; S.busy = true; S.cancelled = false; S.ctrl = new AbortController();
    S.progress = { done: 0, total: chunks.length }; S.msg = '';
    draw();
    const found = [];
    let failed = '';
    try {
      for (let i = 0; i < chunks.length; i++) {
        const raw = await generateJson({
          key: stored.apiKey, model: stored.model, signal: S.ctrl.signal, maxOutputTokens: 8192,
          prompt: buildExtractPrompt({ chunk: chunks[i], index: i + 1, total: chunks.length, subject: S.subject })
        });
        await bumpCalls();
        const got = parseExtract(raw);
        if (!got.ok) { failed = got.error; break; }
        found.push(...got.questions);
        S.progress.done = i + 1;
        draw();
      }
    } catch (e) { failed = (e && e.message) || String(e); }
    S.busy = false; S.progress = null; S.ctrl = null;
    if (found.length) {
      const marked = markDuplicates(found, questions.map(q => q.hash));
      const fresh = marked.filter(q => !q.dup);
      S.aiSkipped = marked.length - fresh.length;
      S.drafts = fresh.map(q => ({ ...q, subject: S.subject, topicIds: [], keep: true, checked: !q.aiAnswer }));
      toast(`${fresh.length} question(s) from Gemini.${S.aiSkipped ? ` ${S.aiSkipped} duplicate(s) skipped.` : ''}`);
    }
    if (failed) S.msg = failed + (found.length ? ' The questions received before the stop are shown.' : '');
    draw();
  };

  const row = (d, i) => {
    const keep = h('input', { type: 'checkbox', 'aria-label': `Keep question ${i + 1}` });
    keep.checked = !!d.keep;
    keep.addEventListener('change', () => { d.keep = keep.checked; });
    const stem = h('textarea', { rows: 2, style: 'width:100%', placeholder: 'Question text', 'aria-label': `Question ${i + 1} text` }, d.stem);
    stem.addEventListener('input', () => { d.stem = stem.value; d.edited = true; });
    const choices = h('textarea', { rows: Math.max(2, d.choices.length), style: 'width:100%', placeholder: 'One choice per line: A. text', 'aria-label': `Question ${i + 1} choices` },
      d.choices.map(c => `${c.key}. ${c.text}`).join('\n'));
    choices.addEventListener('input', () => { d.choices = parseChoices(choices.value); d.type = typeOfChoices(d.choices); d.edited = true; });
    const ans = h('input', { type: 'text', value: d.type === 'identification' ? (d.answerText || '') : (d.answerKey || ''),
      placeholder: d.type === 'identification' ? 'Answer text' : 'Answer letter, for example B', 'aria-label': `Question ${i + 1} answer` });
    ans.addEventListener('input', () => {
      if (d.type === 'identification') d.answerText = ans.value.trim();
      else d.answerKey = ans.value.trim().toUpperCase().slice(0, 1);
      d.edited = true;
    });
    const expl = h('input', { type: 'text', value: d.explanation || '', placeholder: 'Explanation (optional)', style: 'width:100%', 'aria-label': `Question ${i + 1} explanation` });
    expl.addEventListener('input', () => { d.explanation = expl.value; d.edited = true; });
    const pick = h('select', { 'aria-label': `Question ${i + 1} topic` }, [h('option', { value: '' }, 'No topic'), ...topicsOf(S.subject).map(t =>
      h('option', { value: t.id, selected: (d.topicIds || [])[0] === t.id }, t.label))]);
    pick.addEventListener('change', () => { d.topicIds = pick.value ? [pick.value] : []; });
    const check = d.aiAnswer ? (() => {
      const c = h('input', { type: 'checkbox', 'aria-label': `I checked answer ${i + 1}` });
      c.checked = !!d.checked;
      c.addEventListener('change', () => { d.checked = c.checked; });
      return h('label', { class: 'err' }, c, ' I checked this answer');
    })() : null;
    const kind = d.type === 'truefalse' ? 'True or false' : d.type === 'mcq' ? 'Multiple choice' : 'Identification';
    return h('tr', {},
      h('td', {}, keep),
      h('td', {}, stem, choices),
      h('td', {}, h('div', { class: 'tool' }, h('span', { class: 'mut' }, kind), ans), d.aiAnswer ? h('div', { class: 'err' }, 'AI answer — check it') : null, check, expl),
      h('td', {}, pick, d.dup ? h('div', { class: 'mut' }, 'Already in the bank') : null, d.edited ? h('div', { class: 'mut' }, 'Edited') : null));
  };

  // ---------- builder ----------
  const startWith = async (c) => {
    const built = buildQuiz(questions, c, { selfOf: S.selfOf, quizzed: S.quizzed });
    if (!built.items.length) { toast('No questions match. Change the filters.', 'err'); return; }
    const rec = newRun(built.items, { id: newRunId(), subject: c.subject, topicIds: c.topicIds });
    try { await putRun(rec); location.hash = '#/quiz?run=' + encodeURIComponent(rec.id); }
    catch (e) { toast('Could not start the quiz: ' + ((e && e.message) || e), 'err'); }
  };
  const saveBuild = async c => {
    const name = prompt('Name this build, so the same mix is one press later:', `${c.subject} quiz`);
    if (!name || !name.trim()) return;
    const rec = { id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), name: name.trim(), ...c, createdAt: new Date().toISOString() };
    await run(async () => { await saveSets([...S.sets, rec]); toast('Build saved.'); }, 'save the build');
  };
  const config = () => ({
    subject: S.qSubject, topicIds: S.qTopics.slice(), type: S.qType,
    count: Math.min(Math.max(1, Number(S.qCount) || 10), Math.max(1, filterPool(questions, { subject: S.qSubject, topicIds: S.qTopics, type: S.qType }).length)),
    mix: S.qMix
  });

  const buildPanel = () => {
    const c = config();
    const matched = filterPool(questions, c).length;
    const subj = h('select', { 'aria-label': 'Quiz subject' }, SUBJECTS.map(s => h('option', { value: s, selected: s === S.qSubject }, s)));
    subj.addEventListener('change', () => { S.qSubject = subj.value; S.qTopics = []; draw(); });
    const topics = topicsOf(S.qSubject);
    const topicBox = h('div', { style: 'max-height:180px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:8px;min-width:260px' },
      topics.length ? topics.map(t => {
        const box = h('input', { type: 'checkbox' });
        box.checked = S.qTopics.includes(t.id);
        box.addEventListener('change', () => {
          S.qTopics = box.checked ? [...S.qTopics, t.id] : S.qTopics.filter(x => x !== t.id);
          draw();
        });
        return h('label', { style: 'display:block' }, box, ' ' + t.label);
      }) : h('div', { class: 'mut' }, 'No topics in this subject yet.'));
    const type = h('select', {}, TYPES.map(([v, l]) => h('option', { value: v, selected: v === S.qType }, l)));
    type.addEventListener('change', () => { S.qType = type.value; draw(); });
    const count = h('input', { type: 'number', min: 1, max: Math.max(1, matched), value: c.count, style: 'width:80px', 'aria-label': 'Number of questions' });
    count.addEventListener('change', () => { S.qCount = Number(count.value) || 1; draw(); });
    const mix = h('select', {}, MIXES.map(([v, l]) => h('option', { value: v, selected: v === S.qMix }, l)));
    mix.addEventListener('change', () => { S.qMix = mix.value; draw(); });
    const write = h('input', { type: 'checkbox' });
    write.checked = S.writeAssessments;
    write.addEventListener('change', () => run(async () => {
      await saveQuizCfg({ writeAssessments: write.checked });
      toast(write.checked ? 'Quiz results will be added to Assessment History.' : 'Quiz results stay in the Testbank only.');
    }, 'save the quiz setting'));
    return [
      h('section', { class: 'panel' }, h('h2', {}, 'Build a quiz'),
        h('div', { class: 'mut' }, 'A quiz uses only the questions in the bank. It shuts questions and choices. It does not tick Notes/Theory/Drills or change a recall rating.'),
        h('div', { class: 'tool' }, h('label', {}, 'Subject'), subj, h('label', {}, 'Type'), type, h('label', {}, 'Mix'), mix, h('label', {}, 'Questions'), count),
        h('div', { class: 'tool' }, h('label', {}, 'Topics (none ticked = all)'), topicBox),
        h('div', { class: 'mut' }, `${matched} question(s) match this build.`),
        h('div', { class: 'tool' },
          h('button', { class: 'btn-primary', disabled: !matched, onclick: () => startWith(c) }, `Start quiz (${c.count})`),
          h('button', { disabled: !matched, onclick: () => saveBuild(c) }, 'Save this build'),
          h('button', { disabled: !matched, onclick: () => openExport('build', c, `${c.subject} practice quiz`) }, 'Export HTML'))),
      h('section', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, `Saved builds (${S.sets.length})`),
        S.sets.length ? h('table', {}, S.sets.map(s => h('tr', {},
          h('td', {}, s.name), h('td', {}, s.subject || ''), h('td', {}, `${s.count || ''} question(s)`),
          h('td', { class: 'mut' }, (MIXES.find(([v]) => v === s.mix) || [])[1] || 'Random'),
          h('td', {}, h('button', { onclick: () => startWith(s) }, 'Start'), ' ',
            h('button', { onclick: () => run(async () => { await saveSets(S.sets.filter(x => x.id !== s.id)); }, 'delete the build') }, 'Delete')))))
          : h('div', { class: 'mut' }, 'No saved builds yet.')),
      h('section', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Quiz results'),
        h('label', {}, write, ' Add each finished quiz to Assessment History'),
        h('div', { class: 'mut' }, `Off by default. When on, a finished quiz writes one assessment with one row per topic, so Recall can use it as quiz accuracy. When off, the run lives only in this page.${cfg.writeAssessments ? ' This is on now.' : ''}`))
    ];
  };

  const runsPanel = () => {
    const r = [...S.runs];
    return [h('section', { class: 'panel' }, h('h2', {}, `Quiz runs (${r.length})`),
      r.length ? h('div', { style: 'overflow-x:auto' }, h('table', {},
        h('tr', {}, h('th', {}, 'Started'), h('th', {}, 'Subject'), h('th', {}, 'Score'), h('th', {}, 'Status'), h('th', {}, '')),
        r.map(x => {
          const s = scoreRun(x), wrong = (x.items || []).filter(i => i.correct === false).length;
          return h('tr', {},
            h('td', {}, String(x.startedAt || '').replace('T', ' ').slice(0, 16)),
            h('td', {}, x.subject || ''),
            h('td', {}, x.finishedAt ? `${s.correct}/${s.answered} · ${fmtScore(s.accuracy)}` : `${s.answered} of ${s.count} answered`),
            h('td', { class: 'mut' }, x.finishedAt ? (x.savedAssessmentId ? 'Finished · in Assessment History' : 'Finished') : 'Open'),
            h('td', {}, h('a', { class: 'btnlink', href: '#/quiz?run=' + encodeURIComponent(x.id) }, x.finishedAt ? 'Open' : 'Continue'),
              x.finishedAt ? h('button', { style: 'margin-left:6px', onclick: () => openExport('run', x, `${x.subject} quiz · ${String(x.startedAt || '').slice(0, 10)}`) }, 'Export HTML') : null,
              wrong && x.finishedAt ? h('button', { style: 'margin-left:6px', onclick: async () => {
                const items = wrongItems(x);
                const rec = newRun(items, { id: newRunId(), subject: x.subject, topicIds: x.topicIds });
                try { await putRun(rec); location.hash = '#/quiz?run=' + encodeURIComponent(rec.id); }
                catch (e) { toast('Could not start the retake: ' + ((e && e.message) || e), 'err'); }
              } }, `Retake wrong (${wrong})`) : null));
        }))) : h('div', { class: 'mut' }, 'No quiz runs yet. Build one on the Build tab.'))];
  };

  // ---------- import view ----------
  const importView = () => {
    const picker = filePicker();
    const subj = h('select', { 'aria-label': 'Test file subject' }, SUBJECTS.map(s => h('option', { value: s, selected: s === S.subject }, s)));
    subj.addEventListener('change', () => {
      S.subject = subj.value;
      for (const d of S.drafts) { d.subject = S.subject; d.topicIds = []; }
      draw();
    });
    const out = [h('section', { class: 'panel' }, h('h2', {}, 'Import a test file'),
      h('div', { class: 'mut' }, 'PDF or DOCX with real text, up to 25 MB. The file stays on this device.'),
      h('div', { class: 'tool' }, h('label', {}, 'Subject'), subj,
        h('button', { class: 'btn-primary', disabled: S.busy, onclick: () => picker.click() }, S.busy ? 'Reading…' : 'Choose a test file'))), picker];
    if (S.msg) out.push(h('section', { class: 'panel', style: 'margin-top:10px' }, h('p', { class: 'err' }, S.msg)));

    if (S.pick && S.busy && S.progress) {
      const done = S.progress.done, total = S.progress.total;
      out.push(h('section', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Extracting with Gemini'),
        h('div', {}, S.cancelled ? 'Stopping after the current call…' : `Call ${Math.min(done + 1, total)} of ${total}`),
        h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(100 * done / total)}%` })),
        h('div', { class: 'tool' }, h('button', { disabled: S.cancelled, onclick: () => { S.cancelled = true; if (S.ctrl) S.ctrl.abort(); draw(); } }, 'Cancel')),
        h('div', { class: 'mut' }, 'Up to 8,000 words or 40 questions per call. One press, no retry.')));
      return out;
    }

    if (S.pick && S.confirmAI) {
      out.push(h('section', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Send to Gemini?'),
        h('div', { class: 'mut' }, 'This is what leaves your device:'),
        h('div', {}, `${S.pick.name} · ${S.pick.pages} page(s) · ${S.stats.words} word(s) in ${S.stats.calls} call(s), one after another.`),
        h('div', { class: 'mut' }, 'Your Gemini key is used. Answers the file does not have come back marked, and you must check each one.'),
        h('div', { class: 'tool' },
          h('button', { class: 'btn-primary', onclick: runAI }, `Send to Gemini (${S.stats.calls} call(s))`),
          h('button', { onclick: () => { S.confirmAI = false; draw(); } }, 'Do not send'))));
      return out;
    }

    if (S.pick && S.drafts.length) {
      const ticked = S.drafts.filter(d => d.keep).length;
      const unchecked = S.drafts.filter(d => d.keep && d.aiAnswer && !d.checked).length;
      out.push(h('section', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, S.pick.name),
        h('div', { class: 'mut' }, `${fmtSize(S.pick.size)} · ${S.pick.pages} page(s) · ${S.stats.words} word(s) · ${S.drafts.length} question(s) shown · ${S.stats.calls} planned AI call(s)`),
        S.dupes ? h('p', { class: 'mut' }, `${S.dupes} question(s) are already in the bank. They are unticked.`) : null,
        S.aiSkipped ? h('p', { class: 'mut' }, `${S.aiSkipped} duplicate(s) from Gemini were skipped.`) : null,
        h('div', { class: 'mut' }, 'Nothing is saved until you press Accept.')));
      out.push(h('section', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Review'),
        h('div', { style: 'overflow-x:auto' }, h('table', {}, h('tbody', {}, S.drafts.map(row)))),
        h('div', { class: 'tool', style: 'margin-top:10px' },
          h('button', { class: 'btn-primary', disabled: S.busy, onclick: () => accept(false) }, `Accept ticked (${ticked})`),
          h('button', { disabled: S.busy, onclick: () => accept(true) }, `Accept all shown (${S.drafts.length})`),
          h('button', { onclick: () => { if (confirm('Discard this import? Nothing was saved.')) { resetImport(); draw(); } } }, 'Discard')),
        unchecked ? h('div', { class: 'err' }, `${unchecked} AI answer(s) are not checked yet. They cannot be accepted.`) : null));
      return out;
    }

    if (S.pick && S.stats) {
      out.push(h('section', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, S.pick.name),
        h('div', { class: 'mut' }, `${fmtSize(S.pick.size)} · ${S.pick.pages} page(s) · ${S.stats.words} word(s) · ${S.local.length} question(s) found by the local split · ${S.stats.calls} planned AI call(s)`),
        S.stats.numbersFound ? null : h('p', { class: 'err' }, 'No question numbers were found. The local split uses blank lines. Check the order.'),
        h('div', { class: 'tool' },
          h('button', { class: 'btn-primary', disabled: !S.local.length, onclick: useLocal }, `Review the local split (${S.local.length})`),
          h('button', { onclick: () => { S.confirmAI = true; draw(); } }, `Extract with Gemini (${S.stats.calls} call(s))`),
          h('button', { onclick: () => { resetImport(); draw(); } }, 'Choose another file')),
        h('div', { class: 'mut' }, 'Sort and tag reads the file on this device and sends nothing. AI extract sends the text in parts and is best for a messy file.')));
    }
    return out;
  };

  // ---------- library ----------
  const library = () => {
    const byFile = new Map();
    for (const q of questions) byFile.set(q.sourceId, (byFile.get(q.sourceId) || 0) + 1);
    const tot = topicCounts(questions);
    const nameOf = id => { const n = nodes.find(x => x.id === id); return n ? `${n.catalogId ? n.catalogId + ' · ' : ''}${n.name}` : '(removed topic)'; };
    return [
      h('section', { class: 'panel' }, h('h2', {}, `Test files (${files.length})`),
        h('div', { class: 'mut' }, 'The file stays on this device. The JSON backup carries your questions, not the file.'),
        files.length ? h('div', { style: 'overflow-x:auto' }, h('table', {}, files.map(f => h('tr', {},
          h('td', {}, f.name), h('td', {}, f.subject || ''), h('td', {}, fmtSize(f.size)),
          h('td', {}, `${byFile.get(f.id) || 0} question(s)`), h('td', { class: 'mut' }, String(f.addedAt || '').slice(0, 10)),
          h('td', {}, h('button', { onclick: () => {
            const n = byFile.get(f.id) || 0;
            if (confirm(`Remove "${f.name}" and its ${n} question(s)? The file on your computer is not touched.`)) run(() => removeFile(f.id), 'remove the test file');
          } }, 'Remove')))))) : h('div', { class: 'mut' }, 'No test files yet. Open Import to add one.'),
        h('button', { class: 'btn-primary', onclick: () => { S.tab = 'import'; draw(); } }, '+ Import a test file')),
      h('section', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, `Question bank (${questions.length})`),
        questions.length ? h('div', {},
          h('div', {}, `${questions.filter(q => !(q.topicIds || []).length).length} without a topic`),
          [...tot.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => h('div', {}, `${nameOf(id)}: ${n}`)))
          : h('div', { class: 'mut' }, 'No questions yet. Import a test file to start the bank.'))
    ];
  };

  const build = () => {
    const tabs = [['library', 'Library'], ['import', 'Import'], ['build', 'Build'], ['runs', `Runs${S.runs.length ? ` (${S.runs.length})` : ''}`]];
    return [
      h('h1', {}, 'Testbank'),
      h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: S.tab === k ? 'on' : '', onclick: () => { S.tab = k; draw(); } }, l))),
      ...(S.tab === 'build' || S.tab === 'runs' ? [exportPanel()].filter(Boolean) : []),
      ...(S.tab === 'library' ? library() : S.tab === 'import' ? importView() : S.tab === 'build' ? buildPanel() : runsPanel())
    ];
  };

  try { await load(); draw(); }
  catch (e) { root.replaceChildren(h('h1', {}, 'Testbank'), h('p', { class: 'err' }, 'This page failed to load: ' + ((e && e.message) || e))); }
}
