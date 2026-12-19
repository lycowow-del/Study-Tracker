// Standalone quiz HTML. One file, no network, no key, no link back to the app.
// The page uses the approved reviewer structure: sticky progress bar, topic pills, question
// cards under topic banners, score at the end or after each answer, summary and reset.
// Pure functions only, so a Node test can read the whole file.

const LETTERS = 'ABCDEF';
const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const clean = s => String(s == null ? '' : s).trim();

const hash = s => {
  let h = 5381;
  const t = String(s);
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Turn a run's items (or a fresh build) into the data the exported page reads.
// Answers on: a question with no usable answer is left out and counted. Answers off: the file
// is a question sheet with no scoring, so every question is kept.
export function buildExportModel({ title = '', subject = '', topics = [], items = [], answers = true, immediate = false, now = new Date() } = {}) {
  const known = new Map((Array.isArray(topics) ? topics : []).map(t => [t.id, t]));
  const rows = [];
  let dropped = 0;
  for (const q of Array.isArray(items) ? items : []) {
    const stem = clean(q && q.stem);
    if (!stem) continue;
    const type = q.type === 'identification' ? 'identification' : q.type === 'truefalse' ? 'truefalse' : 'mcq';
    let choices = (q.choices || []).map(c => ({ key: clean(c.key).toUpperCase(), text: clean(c.text) })).filter(c => c.text);
    if (type === 'identification') choices = [];
    if (!choices.length && type !== 'identification') { dropped++; continue; }
    let a = '';
    if (type === 'identification') a = clean(q.answerText) || clean(q.answerKey);
    else {
      let i = choices.findIndex(c => c.key === clean(q.answerKey).toUpperCase());
      if (i < 0) i = choices.findIndex(c => norm(c.text) === norm(q.answerText));
      a = i > -1 ? LETTERS[i] : '';
    }
    if (answers && !a) { dropped++; continue; }
    const tid = (q.topicIds || []).filter(id => known.has(id))[0] || 0;
    rows.push({ id: clean(q.id) || 'q' + rows.length, t: tid, type, stem, o: choices.map(c => c.text), a, r: clean(q.explanation) });
  }
  // Group by topic, in the order the caller gave, so the page reads one topic at a time.
  const order = new Map((Array.isArray(topics) ? topics : []).map((t, i) => [t.id, i]));
  rows.sort((x, y) => (x.t ? order.get(x.t) : 9999) - (y.t ? order.get(y.t) : 9999));
  rows.forEach((r, i) => { r.n = i + 1; });
  const used = new Set(rows.map(r => r.t));
  const outTopics = (Array.isArray(topics) ? topics : []).filter(t => used.has(t.id))
    .map(t => ({ id: t.id, code: clean(t.code) || clean(t.id) || 'TOPIC', name: clean(t.name) || clean(t.code) || 'Topic', hand: clean(subject) }));
  if (used.has(0)) outTopics.push({ id: 0, code: 'General', name: 'General', hand: clean(subject) });
  const subj = clean(subject);
  const name = clean(title) || (subj ? subj + ' practice quiz' : 'Practice quiz');
  const iso = now instanceof Date ? now.toISOString().slice(0, 10) : String(now || '').slice(0, 10);
  return {
    title: name,
    subject: subj,
    meta: rows.length + ' question' + (rows.length === 1 ? '' : 's') + ' · built ' + iso,
    coverage: outTopics.map(t => t.code).join(' · '),
    hasAnswers: !!answers,
    immediate: !!immediate,
    key: 'reviewer:' + hash(name + '|' + iso + '|' + rows.map(r => r.id).join(',')),
    topics: outTopics,
    items: rows,
    dropped
  };
}

const CSS = String.raw`
:root{
  --bg:#0f171e; --card:#16222f; --card-2:#1b2b3c; --banner:#12293b; --line:#263a4e; --line-2:#345069;
  --text:#e8eff6; --muted:#98a9ba; --accent:#22d3ee; --accent-soft:rgba(34,211,238,.13); --accent-line:rgba(34,211,238,.5);
  --ok:#34d399; --ok-bg:rgba(52,211,153,.14); --bad:#f87171; --bad-bg:rgba(248,113,113,.14); --warn:#fbbf24; --warn-bg:rgba(251,191,36,.13);
  --serif:Georgia,'Times New Roman',serif;
  --sans:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font-family:var(--sans);font-size:16px;line-height:1.55;
  padding-bottom:calc(96px + env(safe-area-inset-bottom,0px));-webkit-font-smoothing:antialiased}
body.modal-open{overflow:hidden}
button{font-family:inherit;font-size:inherit;color:inherit}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
b,strong{font-weight:650}
.topbar{position:sticky;top:0;z-index:50;background:rgba(15,23,30,.93);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
  border-bottom:1px solid var(--line);padding-top:env(safe-area-inset-top,0px)}
.topbar-in{max-width:900px;margin:0 auto;padding:10px 16px 9px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.tb-count{font-size:15px;font-weight:500}
.tb-count b{color:var(--accent);font-variant-numeric:tabular-nums}
.tb-sub{font-size:12px;color:var(--muted);letter-spacing:.04em;text-transform:uppercase}
.bar{height:4px;background:var(--line)}
.bar span{display:block;height:100%;width:0;background:linear-gradient(90deg,#0891b2,var(--accent));transition:width .25s ease}
.btn{border:1px solid var(--line-2);background:var(--card-2);border-radius:10px;padding:8px 14px;cursor:pointer;font-weight:600;font-size:14px;transition:background .15s,border-color .15s,transform .05s}
.btn:hover{border-color:var(--accent);background:#20364a}
.btn:active{transform:translateY(1px)}
.btn-primary{background:var(--accent);border-color:var(--accent);color:#04222b}
.btn-primary:hover{background:#5ee3f5;border-color:#5ee3f5}
.btn-ghost{background:transparent}
.btn-danger{background:transparent;border-color:var(--bad);color:var(--bad)}
.btn-danger:hover{background:var(--bad-bg);border-color:var(--bad)}
.btn-lg{padding:13px 26px;font-size:16px;border-radius:12px}
.wrap{max-width:900px;margin:0 auto;padding:26px 16px 0}
.exam-head{padding:5px 2px 18px}
.subject-tag{display:inline-block;font-size:12px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);
  border:1px solid var(--accent-line);background:var(--accent-soft);padding:5px 12px;border-radius:999px}
h1{font-family:var(--serif);font-size:clamp(32px,6vw,46px);line-height:1.1;margin:14px 0 8px;letter-spacing:-.01em}
.meta{margin:0;color:var(--muted);font-size:15px}
.pills{display:flex;align-items:center;gap:8px;overflow-x:auto;padding:2px 2px 10px;margin-bottom:6px;scrollbar-width:thin}
.pills-label{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);flex:none;margin-right:2px}
.pill{flex:none;border:1px solid var(--line-2);background:var(--card);color:var(--text);border-radius:999px;padding:6px 14px;font-size:13px;font-weight:600;cursor:pointer;
  display:inline-flex;align-items:center;gap:7px;transition:border-color .15s,background .15s}
.pill:hover{border-color:var(--accent);background:var(--accent-soft)}
.pill .pct{font-size:11px;font-weight:700;padding:1px 7px;border-radius:999px;background:var(--line)}
.pill.bad{border-color:var(--bad)} .pill.bad .pct{background:var(--bad-bg);color:var(--bad)}
.pill.warn{border-color:var(--warn)} .pill.warn .pct{background:var(--warn-bg);color:var(--warn)}
.pill.ok,.pill.great{border-color:var(--ok)} .pill.ok .pct,.pill.great .pct{background:var(--ok-bg);color:var(--ok)}
.results{display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;background:var(--card);border:1px solid var(--line-2);border-radius:14px;padding:16px 20px;margin:8px 0 6px}
.res-score .big{font-family:var(--serif);font-size:34px;font-weight:700;line-height:1}
.res-score .big span{font-size:18px;color:var(--muted);font-weight:400}
.pc{font-size:13px;font-weight:700;margin-top:4px}
.pc.bad{color:var(--bad)} .pc.warn{color:var(--warn)} .pc.ok,.pc.great{color:var(--ok)}
.res-meta{font-size:14px;color:var(--muted);display:flex;gap:14px;flex-wrap:wrap}
.res-meta b{color:var(--text)}
.res-actions{margin-left:auto;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.switch{display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-size:14px;font-weight:600;user-select:none}
.switch input{position:absolute;opacity:0;width:0;height:0}
.switch .track{width:42px;height:24px;border-radius:999px;background:var(--line);border:1px solid var(--line-2);position:relative;transition:background .15s;flex:none}
.switch .track::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#cfe3ef;transition:transform .15s}
.switch input:checked + .track{background:var(--accent);border-color:var(--accent)}
.switch input:checked + .track::after{transform:translateX(18px);background:#04222b}
.switch input:focus-visible + .track{outline:2px solid var(--accent);outline-offset:2px}
.switch em{font-style:normal;color:var(--muted);font-weight:500}
.banner{background:var(--banner);border:1px solid var(--line);border-left:6px solid var(--accent);border-radius:6px 14px 14px 6px;
  padding:14px 18px;margin:30px 0 14px;scroll-margin-top:84px}
.b-eyebrow{font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:var(--accent);font-weight:700}
.banner h2{font-family:var(--serif);font-size:clamp(19px,3.4vw,24px);margin:3px 0 2px;line-height:1.25}
.b-count{font-size:13px;color:var(--muted)}
.qcard{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px 20px 18px;margin:0 0 16px;scroll-margin-top:84px}
.qhead{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.qnum{font-size:12px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--accent)}
.qtopic{font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:2px 9px}
.qstem{font-family:var(--serif);font-weight:700;font-size:clamp(18px,3.2vw,21px);line-height:1.4;margin:0 0 14px}
.opts{display:flex;flex-direction:column;gap:9px}
.opt{display:flex;align-items:flex-start;gap:12px;width:100%;padding:12px 14px;background:var(--card-2);border:1px solid var(--line);border-radius:11px;cursor:pointer;
  transition:border-color .12s,background .12s;text-align:left}
.opt:hover{border-color:var(--accent-line);background:#20364a}
.opt input{flex:none;margin:3px 0 0;width:18px;height:18px;accent-color:var(--accent);cursor:pointer}
.opt .letter{flex:none;width:22px;font-weight:700;color:var(--muted);font-size:15px;line-height:1.55}
.opt .txt{flex:1;min-width:0;font-size:15.5px;overflow-wrap:anywhere}
.opt.selected{border-color:var(--accent);background:var(--accent-soft)}
.opt.selected .letter{color:var(--accent)}
.opt:focus-within{outline:2px solid var(--accent);outline-offset:1px}
.opt.locked{cursor:default}
.opt.locked:hover{background:var(--card-2);border-color:var(--line)}
.opt.locked input{cursor:default}
.opt.correct{border-color:var(--ok);background:var(--ok-bg)}
.opt.correct:hover{background:var(--ok-bg);border-color:var(--ok)}
.opt.correct .letter{color:var(--ok)}
.opt.incorrect{border-color:var(--bad);background:var(--bad-bg)}
.opt.incorrect:hover{background:var(--bad-bg);border-color:var(--bad)}
.opt.incorrect .letter{color:var(--bad)}
.tag{display:block;margin-top:4px;font-size:12px;font-weight:700;letter-spacing:.03em}
.tag.ok{color:var(--ok)} .tag.bad{color:var(--bad)}
.ident{flex:1;min-width:0;background:transparent;border:0;color:inherit;font:inherit;outline:none;padding:0}
.explain{margin-top:14px;border-radius:11px;padding:13px 15px;border:1px solid var(--line);background:rgba(255,255,255,.02)}
.explain.ok{border-color:rgba(52,211,153,.5)} .explain.bad{border-color:rgba(248,113,113,.5)} .explain.skip{border-color:rgba(251,191,36,.5)}
.verdict{font-weight:700;font-size:14px;margin-bottom:6px}
.explain.ok .verdict{color:var(--ok)} .explain.bad .verdict{color:var(--bad)} .explain.skip .verdict{color:var(--warn)}
.explain p{margin:0;font-size:14.5px;color:#d3dee8}
.explain .why b{color:var(--text)}
.explain .trap{margin-top:9px;padding:9px 12px;border-left:3px solid var(--warn);background:var(--warn-bg);border-radius:0 8px 8px 0;color:#f3e2b3}
.explain .trap b{color:var(--warn)}
.empty{text-align:center;padding:36px 16px;color:var(--muted);border:1px dashed var(--line-2);border-radius:14px}
.submit-card{margin:26px 0 8px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;background:var(--card);border:1px solid var(--line-2);border-radius:14px;padding:20px 22px}
.submit-card p{margin:3px 0 0;font-size:14px;color:var(--muted);max-width:52ch}
.submit-card.done{border-color:var(--ok)}
.submit-card .row{display:flex;gap:10px;flex-wrap:wrap}
.fab{position:fixed;right:14px;bottom:calc(16px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px;z-index:40}
.fab button{width:46px;height:46px;border-radius:50%;border:1px solid var(--accent-line);background:rgba(22,34,47,.94);color:var(--accent);
  font-size:20px;line-height:1;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.45);display:grid;place-items:center;transition:background .15s,transform .1s}
.fab button:hover{background:var(--accent-soft)}
.fab button:active{transform:scale(.94)}
.overlay{position:fixed;inset:0;z-index:100;background:rgba(5,10,15,.76);display:flex;align-items:flex-start;justify-content:center;
  padding:calc(20px + env(safe-area-inset-top,0px)) 12px calc(20px + env(safe-area-inset-bottom,0px));overflow-y:auto}
.modal{background:var(--card);border:1px solid var(--line-2);border-radius:18px;width:100%;max-width:820px;box-shadow:0 24px 70px rgba(0,0,0,.6);outline:none}
.m-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:20px 22px 12px;border-bottom:1px solid var(--line)}
.m-head h2{font-family:var(--serif);font-size:24px;margin:0}
.m-head p{margin:2px 0 0;color:var(--muted);font-size:14px}
.m-x{background:transparent;border:1px solid var(--line-2);border-radius:10px;width:36px;height:36px;font-size:18px;cursor:pointer;color:var(--muted);flex:none}
.m-x:hover{color:var(--text);border-color:var(--accent)}
.m-body{padding:18px 22px 22px}
.m-sec{margin-top:24px}
.m-sec:first-child{margin-top:0}
.m-sec h3{font-family:var(--serif);font-size:18px;margin:0 0 10px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.stat{background:var(--card-2);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.stat .k{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);font-weight:700}
.stat .v{font-family:var(--serif);font-size:26px;font-weight:700;line-height:1.2;margin-top:2px;font-variant-numeric:tabular-nums}
.stat .v small{font-size:14px;color:var(--muted);font-family:var(--sans);font-weight:500}
.stat .n{font-size:12px;color:var(--muted)}
.v.bad{color:var(--bad)} .v.warn{color:var(--warn)} .v.ok,.v.great{color:var(--ok)}
.wk{padding:11px 0;border-bottom:1px solid var(--line)}
.wk:last-child{border-bottom:0}
.wk-top{display:flex;justify-content:space-between;gap:12px;align-items:baseline;flex-wrap:wrap}
.wk-name b{font-weight:700}
.wk-name small{color:var(--muted);font-size:13px;margin-left:4px}
.wk-val{font-weight:700;font-size:14px}
.wk-val.bad{color:var(--bad)} .wk-val.warn{color:var(--warn)} .wk-val.ok,.wk-val.great{color:var(--ok)} .wk-val.none{color:var(--muted);font-weight:500}
.wk-bar{height:8px;background:var(--line);border-radius:99px;margin:7px 0 4px;overflow:hidden;position:relative}
.wk-bar span{display:block;height:100%;border-radius:99px}
.wk-bar span.bad{background:var(--bad)} .wk-bar span.warn{background:var(--warn)} .wk-bar span.ok,.wk-bar span.great{background:var(--ok)}
.wk-bar i{position:absolute;top:0;bottom:0;left:75%;width:2px;background:rgba(255,255,255,.35)}
.wk-sub{font-size:12px;color:var(--muted)}
.focus{margin-top:12px;padding:11px 14px;border:1px solid var(--accent-line);background:var(--accent-soft);border-radius:10px;font-size:14px}
.note{color:var(--muted);font-size:13px;margin:8px 0 0}
.danger{margin-top:26px;border:1px solid rgba(248,113,113,.5);background:var(--bad-bg);border-radius:14px;padding:16px 18px;display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between}
.danger p{margin:2px 0 0;font-size:13.5px;color:#f3c9c9;max-width:52ch}
.danger .row{display:flex;gap:10px;flex-wrap:wrap}
.btn-danger-solid{background:var(--bad);border-color:var(--bad);color:#2a0a0a}
.btn-danger-solid:hover{background:#fca5a5;border-color:#fca5a5}
.m-actions{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-top:18px}
.confirm{max-width:480px;margin-top:8vh}
.confirm .m-body p{margin:0;color:#cfdae5}
@media (max-width:640px){
  .stats{grid-template-columns:repeat(2,1fr)}
  .qcard{padding:16px 14px}
  .res-actions{margin-left:0}
  .m-head,.m-body{padding-left:16px;padding-right:16px}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
@media print{
  :root{--bg:#fff;--card:#fff;--card-2:#f6f8fa;--banner:#eef4f8;--line:#d5dde5;--line-2:#b9c6d2;--text:#111;--muted:#555;
    --accent:#0b5c6b;--accent-soft:#eef7f9;--accent-line:#79b6c2;--ok:#177245;--ok-bg:#eaf7f0;--bad:#a4262c;--bad-bg:#fbecec;
    --warn:#7a5a00;--warn-bg:#fdf6e0}
  body{padding-bottom:0}
  .topbar,.fab,.submit-card,.res-actions,.btn,.m-x{display:none!important}
  .wrap{padding:0}
  .qcard,.banner{break-inside:avoid}
  .card,.qcard,.banner{box-shadow:none}
}
`;

// The page shell. DATA is replaced with the model JSON. The script below uses no template
// literals, so this raw string stays safe.
const SHELL = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>__TITLE__</title>
<style>__CSS__</style>
</head>
<body>

<header class="topbar" id="topbar">
  <div class="topbar-in">
    <div>
      <div class="tb-count" id="tbCount" aria-live="polite">Answered <b>0</b> of <b>0</b></div>
      <div class="tb-sub" id="tbSub"></div>
    </div>
    <button class="btn btn-ghost" id="btnSummary" type="button" data-action="summary" hidden>Summary</button>
  </div>
  <div class="bar" id="tbBar" role="progressbar" aria-label="Answered items" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><span id="tbFill"></span></div>
</header>

<main class="wrap" id="top">
  <header class="exam-head">
    <span class="subject-tag" id="examSubject"></span>
    <h1 id="examTitle"></h1>
    <p class="meta" id="examMeta"></p>
    <p class="meta" id="examCoverage"></p>
  </header>

  <nav class="pills" id="pills" aria-label="Jump to topic"></nav>
  <section id="resultsBar" hidden></section>
  <section id="questions" aria-live="off"></section>
  <section id="submitZone"></section>
</main>

<div class="fab" aria-label="Quick scroll">
  <button type="button" id="fabTop" aria-label="Jump to top" title="Top">&#8593;</button>
  <button type="button" id="fabBottom" aria-label="Jump to bottom" title="Bottom">&#8595;</button>
</div>

<div id="modalRoot"></div>

<script>
(function(){
'use strict';
var DATA = __DATA__;
var LETTERS = ['A','B','C','D','E','F'];
var ITEMS = DATA.items || [];
var TOPICS = DATA.topics || [];
var HAS = !!DATA.hasAnswers;
var NOW = !!DATA.immediate;
var KEY = DATA.key;
var topicMap = {};
TOPICS.forEach(function(t){ topicMap[t.id] = t; });

function $(s, r){ return (r || document).querySelector(s); }
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function norm(s){ return String(s == null ? '' : s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
function isRight(it, given){
  if(given === undefined || given === null || String(given).trim() === '') return false;
  if(it.type === 'identification') return norm(given) === norm(it.a);
  return String(given).toUpperCase() === String(it.a).toUpperCase();
}
function answerLabel(it){
  if(it.type === 'identification') return it.a;
  var i = LETTERS.indexOf(String(it.a).toUpperCase());
  return i > -1 && it.o[i] ? LETTERS[i] + '. ' + it.o[i] : String(it.a);
}
function blank(){ return { answers: {}, checked: {}, submitted: false }; }
function load(){
  var st = blank();
  try{
    var raw = window.localStorage.getItem(KEY);
    if(!raw) return st;
    var p = JSON.parse(raw);
    if(!p || typeof p !== 'object') return st;
    if(p.answers && typeof p.answers === 'object'){
      ITEMS.forEach(function(it){
        var v = p.answers[it.id];
        if(typeof v === 'string' || typeof v === 'number') st.answers[it.id] = v;
      });
    }
    if(p.checked && typeof p.checked === 'object') ITEMS.forEach(function(it){ if(p.checked[it.id]) st.checked[it.id] = true; });
    st.submitted = !!p.submitted;
  }catch(e){}
  return st;
}
function save(){ try{ window.localStorage.setItem(KEY, JSON.stringify(state)); }catch(e){} }

var state = load();
var ui = { wrongOnly: false };

function answered(it){ var v = state.answers[it.id]; return v !== undefined && String(v).trim() !== ''; }
function answeredCount(){ var n = 0; ITEMS.forEach(function(it){ if(answered(it)) n++; }); return n; }
function cardGraded(it){ return HAS && (state.submitted || (NOW && answered(it) && (it.type !== 'identification' || !!state.checked[it.id]))); }
function grade(){
  var r = { correct:0, wrong:0, unanswered:0, total:ITEMS.length, by:{} };
  TOPICS.forEach(function(t){ r.by[t.id] = { c:0, n:0 }; });
  ITEMS.forEach(function(it){
    var b = r.by[it.t];
    if(b) b.n++;
    if(!answered(it)){ r.unanswered++; return; }
    if(isRight(it, state.answers[it.id])){ r.correct++; if(b) b.c++; }
    else r.wrong++;
  });
  return r;
}
function isMissed(it){ return !answered(it) || !isRight(it, state.answers[it.id]); }
function pct(a, b){ return b ? Math.round(a / b * 100) : 0; }
function band(p){
  if(p < 60) return { cls:'bad', label:'Needs improvement' };
  if(p < 75) return { cls:'warn', label:'Developing' };
  if(p < 90) return { cls:'ok', label:'Proficient' };
  return { cls:'great', label:'Strong' };
}
function usedTopics(){
  var seen = {}, out = [];
  ITEMS.forEach(function(it){ if(!seen[it.t]){ seen[it.t] = 1; out.push(topicMap[it.t]); } });
  return out;
}
function scrollToEl(el, extra){
  if(!el) return;
  var h = $('#topbar').offsetHeight;
  var y = el.getBoundingClientRect().top + window.pageYOffset - h - (extra === undefined ? 12 : extra);
  window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
}

function renderTopbar(){
  var n = answeredCount(), tot = ITEMS.length;
  $('#tbCount').innerHTML = 'Answered <b>' + n + '</b> of <b>' + tot + '</b>';
  $('#tbSub').textContent = HAS ? (state.submitted ? 'Graded' : (NOW ? 'Check each answer' : 'In progress')) : 'No answers in this file';
  $('#tbFill').style.width = pct(n, tot) + '%';
  var bar = $('#tbBar');
  bar.setAttribute('aria-valuemax', tot);
  bar.setAttribute('aria-valuenow', n);
  $('#btnSummary').hidden = !HAS;
}
function renderPills(){
  var r = state.submitted ? grade() : null;
  var h = '<span class="pills-label">Jump to</span>';
  usedTopics().forEach(function(t){
    var cls = '', badge = '';
    if(r && r.by[t.id]){ var b = r.by[t.id], p = pct(b.c, b.n); cls = ' ' + band(p).cls; badge = '<span class="pct">' + p + '%</span>'; }
    h += '<button type="button" class="pill' + cls + '" data-topic="' + t.id + '" title="' + esc(t.name) + '">' + esc(t.code) + badge + '</button>';
  });
  $('#pills').innerHTML = h;
}
function explainHTML(it, chosen){
  var has = answered(it), ok = has && isRight(it, chosen);
  var cls = ok ? 'ok' : (has ? 'bad' : 'skip');
  var v = ok ? '&#10004; Correct' : (has ? '&#10008; Incorrect · correct answer: ' + esc(answerLabel(it)) : '&#9675; Not answered · correct answer: ' + esc(answerLabel(it)));
  var main = it.r || '', trap = '', ti = main.indexOf('Trap:');
  if(ti > -1){ trap = main.slice(ti + 5).trim(); main = main.slice(0, ti).trim(); }
  return '<div class="explain ' + cls + '"><div class="verdict">' + v + '</div>' +
    (main ? '<p class="why"><b>Rationale.</b> ' + esc(main) + '</p>' : '') +
    (trap ? '<p class="trap"><b>&#9888; Trap.</b> ' + esc(trap) + '</p>' : '') + '</div>';
}
function cardHTML(it){
  var graded = cardGraded(it), chosen = state.answers[it.id], has = answered(it);
  var isOk = has && isRight(it, chosen);
  var cls = 'qcard' + (has ? ' answered' : '') + (graded ? (isOk ? ' is-correct' : ' is-wrong') : '');
  var topic = topicMap[it.t] || { code:'General' };
  var h = '<article class="' + cls + '" id="' + it.id + '"><div class="qhead"><span class="qnum">Question ' + it.n + '</span>' +
    '<span class="qtopic">' + esc(topic.code) + '</span></div>' +
    '<h3 class="qstem" id="' + it.id + '-s">' + esc(it.s) + '</h3>';
  if(it.type === 'identification'){
    var oc = 'opt' + (graded ? (isOk ? ' correct locked' : ' incorrect locked') : (has ? ' selected' : ''));
    h += '<div class="opts"><label class="' + oc + '"><span class="letter">&#9998;</span>' +
      '<input class="ident" type="text" data-id="' + it.id + '" value="' + esc(chosen || '') + '"' + (graded ? ' disabled' : '') +
      ' placeholder="Type your answer" aria-labelledby="' + it.id + '-s">' +
      (graded ? '<span class="tag ' + (isOk ? 'ok' : 'bad') + '">' + (isOk ? 'Your answer · Correct' : 'Your answer') + '</span>' : '') +
      '</label>';
    if(NOW && !graded) h += '<div class="tool" style="margin-top:9px"><button type="button" class="btn" data-check="' + it.id + '"' + (has ? '' : ' disabled') + '>Check answer</button></div>';
    h += '</div>';
  } else {
    h += '<div class="opts" role="radiogroup" aria-labelledby="' + it.id + '-s">';
    (it.o || []).forEach(function(text, i){
      var oc = 'opt', tag = '';
      if(graded){
        oc += ' locked';
        if(LETTERS[i] === it.a){ oc += ' correct'; tag = '<span class="tag ok">' + (LETTERS[i] === chosen ? 'Your answer · Correct' : 'Correct answer') + '</span>'; }
        else if(LETTERS[i] === chosen){ oc += ' incorrect'; tag = '<span class="tag bad">Your answer</span>'; }
      } else if(LETTERS[i] === chosen) oc += ' selected';
      h += '<label class="' + oc + '"><input type="radio" name="' + it.id + '" data-id="' + it.id + '" value="' + LETTERS[i] + '"' +
        (LETTERS[i] === chosen ? ' checked' : '') + (graded ? ' disabled' : '') + '>' +
        '<span class="letter">' + LETTERS[i] + '.</span><span class="txt">' + esc(text) + tag + '</span></label>';
    });
    h += '</div>';
  }
  if(graded) h += explainHTML(it, chosen);
  return h + '</article>';
}
function renderQuestions(){
  var wrongOnly = state.submitted && ui.wrongOnly;
  var h = '', shown = 0;
  usedTopics().forEach(function(t){
    var items = ITEMS.filter(function(it){ return it.t === t.id; });
    var vis = wrongOnly ? items.filter(isMissed) : items;
    if(!vis.length) return;
    shown += vis.length;
    h += '<div class="banner" id="topic-' + t.id + '"><div class="b-eyebrow">' + esc(t.hand || '') + ' · ' + esc(t.code) + '</div>' +
      '<h2>' + esc(t.code) + ' · ' + esc(t.name) + '</h2>' +
      '<div class="b-count">' + (wrongOnly ? vis.length + ' of ' + items.length + ' items to review' : items.length + ' item' + (items.length === 1 ? '' : 's')) + '</div></div>';
    vis.forEach(function(it){ h += cardHTML(it); });
  });
  if(!shown) h = wrongOnly
    ? '<div class="empty"><b>No wrong items.</b><br>Every question was answered correctly. Turn the filter off to review all rationales.</div>'
    : '<div class="empty"><b>No items in this file.</b></div>';
  $('#questions').innerHTML = h;
}
function renderResults(){
  var el = $('#resultsBar');
  if(!HAS || !state.submitted){ el.hidden = true; el.innerHTML = ''; return; }
  var r = grade(), p = pct(r.correct, r.total), b = band(p);
  el.hidden = false;
  el.innerHTML = '<div class="results">' +
    '<div class="res-score"><div class="big">' + r.correct + '<span> / ' + r.total + '</span></div><div class="pc ' + b.cls + '">' + p + '% · ' + b.label + '</div></div>' +
    '<div class="res-meta"><span><b>' + r.correct + '</b> correct</span><span><b>' + r.wrong + '</b> wrong</span><span><b>' + r.unanswered + '</b> unanswered</span></div>' +
    '<div class="res-actions"><label class="switch"><input type="checkbox" id="wrongOnly"' + (ui.wrongOnly ? ' checked' : '') + '>' +
    '<span class="track"></span><span>Only wrong items <em>(' + (r.wrong + r.unanswered) + ')</em></span></label>' +
    '<button type="button" class="btn btn-ghost" data-action="summary">Open summary</button></div></div>';
}
function renderSubmit(){
  var el = $('#submitZone');
  if(!HAS){ el.innerHTML = ''; return; }
  if(state.submitted){
    el.innerHTML = '<div class="submit-card done"><div><strong>This quiz has been graded and locked.</strong>' +
      '<p>Review the rationales above, or open the summary to see which topics need the most work.</p></div>' +
      '<div class="row"><button type="button" class="btn" data-action="summary">Open summary</button></div></div>';
    return;
  }
  var n = answeredCount(), tot = ITEMS.length;
  el.innerHTML = '<div class="submit-card"><div><strong>' + n + ' of ' + tot + ' answered</strong>' +
    '<p>Unanswered items are scored as incorrect. Once submitted, this quiz is graded and locked.</p></div>' +
    '<button type="button" class="btn btn-primary btn-lg" data-action="submit">' + (NOW ? 'Finish quiz' : 'Submit quiz') + '</button></div>';
}
function renderAll(){ renderTopbar(); renderResults(); renderQuestions(); renderPills(); renderSubmit(); }

var modalRoot = $('#modalRoot'), modalEl = null, lastFocus = null;
function openModal(html, cls){
  var reopen = !!modalEl;
  if(modalEl){ modalRoot.removeChild(modalEl); modalEl = null; }
  if(!reopen) lastFocus = document.activeElement;
  var ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = '<div class="modal ' + (cls || '') + '" role="dialog" aria-modal="true" aria-labelledby="mTitle" tabindex="-1">' + html + '</div>';
  modalRoot.appendChild(ov);
  document.body.classList.add('modal-open');
  modalEl = ov;
  ov.addEventListener('mousedown', function(e){ if(e.target === ov) closeModal(); });
  ov.firstChild.focus();
}
function closeModal(){
  if(!modalEl) return;
  modalRoot.removeChild(modalEl); modalEl = null;
  document.body.classList.remove('modal-open');
  if(lastFocus && lastFocus.focus){ try{ lastFocus.focus({ preventScroll:true }); }catch(e){} }
}
document.addEventListener('keydown', function(e){
  if(!modalEl) return;
  if(e.key === 'Escape'){ e.preventDefault(); closeModal(); return; }
  if(e.key === 'Tab'){
    var f = modalEl.querySelectorAll('button,[href],input,[tabindex]:not([tabindex="-1"])');
    if(!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if(e.shiftKey && (document.activeElement === first || document.activeElement === modalEl)){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
  }
});
function confirmDialog(title, body, actions){
  var h = '<div class="m-head"><div><h2 id="mTitle">' + esc(title) + '</h2></div></div>' +
    '<div class="m-body"><p>' + body + '</p><div class="m-actions">' +
    actions.map(function(a, i){ return '<button type="button" class="btn ' + a.cls + '" data-cf="' + i + '">' + esc(a.label) + '</button>'; }).join('') +
    '</div></div>';
  var m = openModal(h, 'confirm');
  m.addEventListener('click', function(e){
    var b = e.target.closest('[data-cf]'); if(!b) return;
    var a = actions[+b.getAttribute('data-cf')];
    closeModal(); if(a.fn) a.fn();
  });
}

function summaryHTML(){
  var r = grade(), p = pct(r.correct, r.total), b = band(p);
  var topics = usedTopics(), rows = '', gc = 0, gt = 0;
  var graded = [], pending = [];
  topics.forEach(function(t){
    var x = r.by[t.id] || { c:0, n:0 };
    if(x.n){ graded.push(t); gc += x.c; gt += x.n; } else pending.push(t);
  });
  graded.sort(function(a, b2){
    var x = r.by[a.id], y = r.by[b2.id];
    return pct(x.c, x.n) - pct(y.c, y.n);
  });
  graded.forEach(function(t){
    var x = r.by[t.id], q = pct(x.c, x.n), bd = band(q);
    rows += '<div class="wk"><div class="wk-top"><span class="wk-name"><b>' + esc(t.code) + '</b><small>' + esc(t.name) + '</small></span>' +
      '<span class="wk-val ' + bd.cls + '">' + q + '% – ' + bd.label + '</span></div>' +
      '<div class="wk-bar"><span class="' + bd.cls + '" style="width:' + Math.max(q, 2) + '%"></span><i title="75% benchmark"></i></div>' +
      '<div class="wk-sub">' + x.c + ' of ' + x.n + ' correct</div></div>';
  });
  pending.forEach(function(t){
    rows += '<div class="wk"><div class="wk-top"><span class="wk-name"><b>' + esc(t.code) + '</b><small>' + esc(t.name) + '</small></span>' +
      '<span class="wk-val none">Not answered yet</span></div><div class="wk-bar"><i></i></div></div>';
  });
  var weak = graded.filter(function(t){ var x = r.by[t.id]; return pct(x.c, x.n) < 75; }).slice(0, 3);
  var focus = weak.length
    ? '<div class="focus"><b>Focus next:</b> ' + weak.map(function(t){ var x = r.by[t.id]; return esc(t.code) + ' (' + pct(x.c, x.n) + '%)'; }).join(', ') + '. Re-read these topics first.</div>'
    : '<div class="focus"><b>Nice.</b> Every graded topic is at or above the 75% benchmark.</div>';
  var stats = '<div class="stats">' +
    '<div class="stat"><div class="k">Score</div><div class="v ' + b.cls + '">' + r.correct + ' <small>/ ' + r.total + '</small></div><div class="n">correct</div></div>' +
    '<div class="stat"><div class="k">Percentage</div><div class="v ' + b.cls + '">' + p + '%</div><div class="n">' + b.label + '</div></div>' +
    '<div class="stat"><div class="k">Answered</div><div class="v">' + (r.correct + r.wrong) + ' <small>/ ' + r.total + '</small></div><div class="n">' + pct(r.correct + r.wrong, r.total) + '%</div></div>' +
    '<div class="stat"><div class="k">Remaining</div><div class="v">' + r.unanswered + '</div><div class="n">unanswered</div></div></div>';
  return '<div class="m-head"><div><h2 id="mTitle">Summary</h2></div>' +
    '<button type="button" class="m-x" data-close aria-label="Close summary">&#10005;</button></div>' +
    '<div class="m-body"><div class="m-sec">' + stats + '</div>' +
    '<div class="m-sec"><h3>Weakpoints</h3>' + rows + focus +
    '<p class="note">Bands: below 60% Needs improvement · 60–74% Developing · 75–89% Proficient · 90%+ Strong. The white tick marks 75%.</p></div>' +
    '<div class="danger" id="dangerZone">' + dangerIdle() + '</div>' +
    '<div class="m-actions"><button type="button" class="btn btn-primary" data-close>Close</button></div></div>';
}
function dangerIdle(){
  return '<div><b>Reset all progress</b><p>Erases every answer and grade in this file. This is the only action that clears saved progress.</p></div>' +
    '<button type="button" class="btn btn-danger" data-reset="ask">Reset all progress</button>';
}
function dangerConfirm(){
  return '<div><b>Erase everything?</b><p>All answers and graded results will be permanently removed. This cannot be undone.</p></div>' +
    '<div class="row"><button type="button" class="btn btn-danger-solid" data-reset="yes">Yes, erase all progress</button>' +
    '<button type="button" class="btn btn-ghost" data-reset="no">Keep my progress</button></div>';
}
function openSummary(){ if(HAS) openModal(summaryHTML(), ''); }
function resetAll(){
  state = blank();
  ui.wrongOnly = false;
  try{ window.localStorage.removeItem(KEY); }catch(e){}
  closeModal();
  renderAll();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function refreshCard(it){
  var el = document.getElementById(it.id);
  if(el) el.outerHTML = cardHTML(it);
}
function doSubmit(){
  state.submitted = true;
  ui.wrongOnly = false;
  save();
  renderAll();
  window.scrollTo({ top: 0, behavior: 'auto' });
  openSummary();
}
function trySubmit(){
  var left = ITEMS.length - answeredCount();
  if(left > 0){
    confirmDialog('Submit with unanswered items?', 'This quiz still has <b>' + left + '</b> unanswered item' + (left > 1 ? 's' : '') + '. They will be scored as incorrect, and the quiz will be locked after grading.', [
      { label: 'Submit anyway', cls: 'btn-primary', fn: doSubmit },
      { label: 'Keep answering', cls: 'btn-ghost', fn: null }
    ]);
  } else doSubmit();
}

document.addEventListener('click', function(e){
  var t = e.target, el;
  if((el = t.closest('[data-topic]'))){
    var target = document.getElementById('topic-' + el.getAttribute('data-topic'));
    if(target) scrollToEl(target, 10);
    return;
  }
  if((el = t.closest('[data-check]'))){
    var cid = el.getAttribute('data-check');
    state.checked[cid] = true;
    save();
    var it = ITEMS.filter(function(x){ return x.id === cid; })[0];
    if(it && !answered(it)) return;
    if(it) refreshCard(it);
    renderTopbar();
    return;
  }
  if((el = t.closest('[data-action]'))){
    var a = el.getAttribute('data-action');
    if(a === 'submit') trySubmit();
    else if(a === 'summary') openSummary();
    return;
  }
  if(t.closest('[data-close]')){ closeModal(); return; }
  if((el = t.closest('[data-reset]'))){
    var r = el.getAttribute('data-reset'), zone = $('#dangerZone');
    if(r === 'ask' && zone){ zone.innerHTML = dangerConfirm(); var b = zone.querySelector('[data-reset="no"]'); if(b) b.focus(); }
    else if(r === 'no' && zone){ zone.innerHTML = dangerIdle(); }
    else if(r === 'yes'){ resetAll(); }
  }
});

document.addEventListener('change', function(e){
  var t = e.target;
  if(t && t.id === 'wrongOnly'){
    ui.wrongOnly = t.checked;
    renderQuestions(); renderPills();
    return;
  }
  if(!t || !t.hasAttribute('data-id')) return;
  var id = t.getAttribute('data-id');
  var it = ITEMS.filter(function(x){ return x.id === id; })[0];
  if(!it || state.submitted) return;
  if(it.type === 'identification'){
    var v = String(t.value || '').trim();
    if(v) state.answers[id] = v; else delete state.answers[id];
    save();
    if(NOW) refreshCard(it);
    renderTopbar(); renderSubmit();
    return;
  }
  state.answers[id] = t.value;
  save();
  refreshCard(it);
  renderTopbar(); renderPills(); renderSubmit();
});

$('#fabTop').addEventListener('click', function(){ window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('#fabBottom').addEventListener('click', function(){ window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }); });

$('#examSubject').textContent = DATA.subject;
$('#examTitle').textContent = DATA.title;
$('#examMeta').textContent = DATA.meta;
$('#examCoverage').textContent = DATA.coverage ? 'Coverage: ' + DATA.coverage : '';
renderAll();
})();
</script>
</body>
</html>
`;

export function buildQuizHtml(model) {
  const data = JSON.stringify(model)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return SHELL
    .replace('__TITLE__', esc(model.title))
    .replace('__CSS__', CSS)
    .replace('__DATA__', data);
}
