// Quiz runner: one question at a time, the answer hidden until you submit it. Every answer is
// saved on this device, so closing the app does not lose a run.
import * as db from './db.js';
import { h, toast } from './ui.js';
import { isCorrect, scoreRun, wrongItems, assessmentFromRun } from './quiz.js';
import { attemptInfo, toolsFor } from './model.js';
import { getRun, putRun, quizCfg, newRunId } from './testbank.js';

const answerLabel = it => it.type === 'identification'
  ? (it.answerText || it.answerKey || '(no answer)')
  : `${it.answerKey || '?'}. ${(it.choices || []).find(c => c.key === it.answerKey)?.text || ''}`.trim();

const givenLabel = it => it.correct == null || !String(it.choice || '').trim()
  ? '–'
  : it.type === 'identification' ? it.choice : `${it.choice.toUpperCase()}. ${(it.choices || []).find(c => c.key === it.choice.toUpperCase())?.text || ''}`;

export async function quizPage(root) {
  const param = new URLSearchParams(String(location.hash).split('?')[1] || '');
  const id = param.get('run') || '';
  const run = id ? await getRun(id) : null;
  if (!run) {
    root.replaceChildren(h('section', { class: 'panel' }, h('h1', {}, 'Quiz'),
      h('p', { class: 'mut' }, 'This quiz was not found. It may have been removed with its test file.'),
      h('a', { class: 'btnlink', href: '#/testbank' }, 'Back to the Testbank')));
    return;
  }
  const first = run.items.findIndex(i => i.correct == null);
  const S = { i: first < 0 ? run.items.length - 1 : first, shown: first < 0, t0: Date.now(), busy: false };
  const draw = () => root.replaceChildren(...build());
  const save = async () => {
    const s = scoreRun(run);
    run.correct = s.correct;
    run.accuracy = s.accuracy;
    await putRun(run);
  };

  const submit = async given => {
    const it = run.items[S.i];
    if (!it || it.correct != null) return;
    it.choice = String(given || '').trim();
    it.correct = isCorrect(it, it.choice);
    it.ms = Math.max(0, Date.now() - S.t0);
    S.shown = true;
    try { await save(); } catch (e) { toast('Could not save this answer: ' + ((e && e.message) || e), 'err'); }
    draw();
  };
  const next = async () => {
    if (S.i + 1 >= run.items.length) return finish();
    S.i++; S.shown = false; S.t0 = Date.now(); draw();
  };
  const finish = async () => {
    run.finishedAt = new Date().toISOString();
    run.accuracy = scoreRun(run).accuracy;
    run.correct = scoreRun(run).correct;
    await putRun(run);
    const cfg = await quizCfg();
    if (cfg.writeAssessments && !run.savedAssessmentId) {
      try {
        const types = await db.assessTypes();
        const tools = toolsFor(types, run.subject);
        const typeId = (tools.find(t => /quiz/i.test(t.name)) || tools[0] || {}).id || '';
        const list = (await db.all('assessments')).filter(a => !a.removedAt);
        const ai = attemptInfo(run.subject, 'Testbank quiz', list);
        const made = assessmentFromRun(run, { typeId, attemptKind: ai.kind, attemptNo: ai.no });
        if (made) {
          await db.saveAssessment(made.assessment, made.rows.map(r => ({ id: `${made.assessment.id}|${r.groupId}`, assessmentId: made.assessment.id, ...r })));
          run.savedAssessmentId = made.assessment.id;
          await putRun(run);
          toast('Result saved to Assessment History.');
        } else {
          toast('No question had a topic, so no assessment was written.', 'err');
        }
      } catch (e) {
        toast('The quiz is saved, but the assessment failed: ' + ((e && e.message) || e), 'err');
      }
    }
    draw();
  };
  const retakeWrong = async () => {
    const items = wrongItems(run);
    if (!items.length) return;
    const nr = {
      id: newRunId(), builtAt: new Date().toISOString(), startedAt: new Date().toISOString(), finishedAt: null,
      subject: run.subject, topicIds: (run.topicIds || []).slice(), count: items.length, correct: 0, accuracy: null,
      items, savedAssessmentId: ''
    };
    await putRun(nr);
    location.hash = '#/quiz?run=' + encodeURIComponent(nr.id);
  };

  const result = () => {
    const s = scoreRun(run);
    const wrong = run.items.filter(i => i.correct === false).length;
    return [
      h('section', { class: 'panel' }, h('h1', {}, 'Quiz result'),
        h('div', { style: 'font-size:22px;font-weight:700' }, `${s.correct} of ${s.answered} correct` + (s.accuracy == null ? '' : ` · ${s.accuracy.toFixed(1)}%`)),
        h('div', { class: 'mut' }, `${run.subject || 'No subject'} · ${String(run.finishedAt || '').replace('T', ' ').slice(0, 16)}`),
        run.savedAssessmentId ? h('div', { class: 'mut' }, 'This result is in Assessment History.') : null,
        h('div', { class: 'tool', style: 'margin-top:10px' },
          wrong ? h('button', { class: 'btn-primary', onclick: retakeWrong }, `Retake the wrong ones (${wrong})`) : null,
          h('button', { onclick: () => { location.hash = '#/testbank'; } }, 'Back to the Testbank'))),
      h('section', { class: 'panel', style: 'margin-top:10px' }, h('h2', {}, 'Every question'),
        h('div', { style: 'overflow-x:auto' }, h('table', {},
          h('tr', {}, h('th', {}, 'Question'), h('th', {}, 'Your answer'), h('th', {}, 'Correct answer')),
          run.items.map(it => h('tr', {},
            h('td', {}, it.stem, it.correct === false && it.explanation ? h('div', { class: 'mut' }, it.explanation) : null),
            h('td', { class: it.correct === true ? '' : 'err' }, givenLabel(it)),
            h('td', {}, answerLabel(it)))))))
    ];
  };

  const question = () => {
    const it = run.items[S.i] || {};
    const done = run.items.filter(i => i.correct === true || i.correct === false).length;
    const s = scoreRun(run);
    const kind = it.type === 'truefalse' ? 'True or false' : it.type === 'identification' ? 'Identification' : 'Multiple choice';
    const body = [];
    if (it.correct == null || !S.shown) {
      if (it.type === 'identification') {
        const input = h('input', { type: 'text', placeholder: 'Your answer', style: 'min-width:260px', 'aria-label': 'Your answer' });
        input.addEventListener('keydown', e => { if (e.key === 'Enter') submit(input.value); });
        body.push(h('div', { class: 'tool' }, input, h('button', { class: 'btn-primary', onclick: () => submit(input.value) }, 'Submit answer')));
      } else {
        body.push(h('div', {}, (it.choices || []).map(c => h('button', { class: 'quizopt', onclick: () => submit(c.key) }, `${c.key}. ${c.text}`))));
      }
    } else {
      const ok = it.correct === true;
      body.push(h('div', { class: ok ? '' : 'err', style: 'font-weight:700;margin:6px 0' }, ok ? 'Correct' : 'Not correct'));
      body.push(h('div', {}, 'Answer: ' + answerLabel(it)));
      if (it.explanation) body.push(h('div', { class: 'mut' }, it.explanation));
      body.push(h('div', { class: 'tool', style: 'margin-top:10px' },
        h('button', { class: 'btn-primary', onclick: next }, S.i + 1 >= run.items.length ? 'See the score' : 'Next question')));
    }
    return [
      h('section', { class: 'panel' }, h('h1', {}, 'Quiz'),
        h('div', { class: 'mut' }, `${run.subject || 'No subject'} · Question ${S.i + 1} of ${run.items.length} · ${done} answered · ${s.correct} correct`),
        h('div', { class: 'bar', style: 'margin:8px 0' }, h('i', { style: `width:${Math.round(100 * done / Math.max(1, run.items.length))}%` })),
        h('div', { class: 'mut' }, kind),
        h('div', { style: 'font-size:18px;font-weight:600;margin:8px 0' }, it.stem),
        ...body,
        h('div', { style: 'margin-top:12px' }, h('a', { class: 'btnlink', href: '#/testbank' }, 'Save and leave')))];
  };

  const build = () => run.finishedAt ? result() : question();
  try { draw(); }
  catch (e) { root.replaceChildren(h('p', { class: 'err' }, 'This quiz failed to load: ' + ((e && e.message) || e))); }
}
