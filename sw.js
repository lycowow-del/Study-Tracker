// Service worker: keeps the app shell available offline. Bump VERSION on every release so browsers install the update.
// It never touches IndexedDB, so your study data is unaffected by updates or by clearing this cache.
const VERSION = '0.50.0';
const CACHE = 'cpale-tracker-' + VERSION;
// Every entry must exist in the repo: cache.addAll rejects the whole install if one URL 404s, which silently kills offline mode and update delivery.
const ASSETS = ['./', './index.html', './manifest.webmanifest', './css/app.css', './css/integ.css', './css/tasks.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './data/syllabi.json', './data/topic-catalog.json',
  './js/analytics-view.js', './js/analytics.js', './js/assessments.js', './js/backup.js', './js/calendar.js', './js/dashboard.js', './js/data.js', './js/db.js',   './js/integ-view.js', './js/integ-plan.js', './js/integ-topics.js', './js/ics.js', './js/integ.js', './js/links.js', './js/main.js', './js/model.js', './js/office-links.js',
  './js/doc-text.js', './js/docs.js', './js/annots.js', './js/pdf-pane.js', './js/week-engine.js', './js/week-view.js', './js/gemini.js', './js/reader-view.js', './js/plan-rules.js', './js/planner-view.js', './js/planner.js', './js/recall.js', './js/study-view.js', './js/pwa.js', './js/reco.js', './js/screening.js', './js/sprint2.js', './js/syllabus-edit.js', './js/tasks-view.js', './js/tasks.js', './js/testbank-text.js', './js/testbank-ai.js', './js/testbank-files.js', './js/testbank.js', './js/testbank-view.js', './js/testbank-export.js', './js/quiz.js', './js/quiz-view.js', './js/tools.js', './js/track.js', './js/ui.js', './js/version.js', './js/views.js',
  './vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs', './vendor/mammoth.browser.min.js'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('cpale-tracker-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// The page asks for the update explicitly, so an update never reloads the app while you are mid-entry.
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const shell = () => req.mode === 'navigate' ? caches.match('./index.html') : undefined;
    try { return await fetch(req); } catch (err) { return (await shell()) || new Response('Offline and not cached.', { status: 503, headers: { 'Content-Type': 'text/plain' } }); }
  })());
});
