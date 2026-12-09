# CPALE Tracker — Stage 2 Backlog

Source: Sprint planning (S0–S2 complete; S3–S8 and extras pending).

## Status legend
- [x] Done
- [ ] Pending

## Sprint 0 — Foundation
- [x] Fix `sw.js` VERSION and phantom ASSETS entries
- [x] Guard `js/db.js` migrations with `mk()`
- [x] Verify fresh and legacy migrations

## Sprint 1 — Syllabus & Command Center
- [x] E1 Link classification and copy
- [x] E2 `?subj=…&focus=…` deep-link scroll/highlight
- [x] E3 Inline syllabus editor
- [x] E4 Spreadsheet re-import panel (Syllabus page)
- [x] E5 Six syllabi in `data/syllabi.json` (official CPALE syllabus numbering)
- [x] E6 Compact Command Center with help

## Sprint 2 — Self-rating, Blocks, TOS weighting
- [x] E7 Self-rating (1–10 confidence; tie-breaker + over/under-confidence flag)
- [x] E8 Four study blocks (Completion, Mastery, Pre-week, Final week) with editable dates
- [x] E9 Design tokens and shared components
- [x] E17 TOS weighting in recommendations, screening allocation, and planner
- [x] Calendar page (`#/calendar`) with block ranges, missed-work list, exam date

## Sprint 3 — Study time & goals (DONE in v0.13.1)
- [x] Analytics → "Study time" panel: totals (7/30 days), per-subject breakdown with weekly goal, 14-day daily bar
- [x] Settings → weekly goal (min/week) per subject; stored under settings key `goals`
- [x] New `db.goalsCfg()` helper

## Sprint 3b — Figma redesign (DONE in v0.13.2)
- [x] Light theme (purple accent) replacing dark theme; new sidebar shell with grouped nav
- [x] Command Center redesign: hero card, 5 KPI cards, subject readiness + next actions, more-detail collapsible
- [x] New CSS tokens/components (hero, kpicard, twocol, navgroup, brandbox, sidebarfoot)

## Sprint 4 — Study workspace (DONE in v0.14.0)
- [x] Study page (`#/study`): focus timer with elapsed clock, manual study log, daily focus heatmap
- [x] Recent sessions table with remove/restore, plus "Add result" deep link for practice and assessment sessions
- [x] Planner: "Start study" on every saved and missed plan item deep-links to the Study page; timer UI removed from Planner
- [x] Shared `STUDY_ACTIVITIES` list used by both Planner and Study

## Sprint 5 — Midpoint fix checkpoint (DONE in v0.14.1)
- [x] Study log no longer silently stops at 12 sessions (Show all N / Show latest 12)
- [x] Session ids carry a random suffix, so two writes in the same millisecond both survive
- [x] Topic is validated against the current subject before a session is saved (no orphan gid from a stale deep link)
- [x] Heatmap keeps the month you were viewing when you leave the page and return
- [x] Dead `logPanel()` and its unused `timer` fetch removed from `js/planner-view.js`
- [x] `data/far-index.json` deleted for good and dropped from `sw.js` ASSETS

## Sprint 6 — Readable, LMS-style redesign (DONE in v0.15.0)
- [x] One control system on every page: one filled primary action per panel, quiet secondary buttons, number fields carry their unit inside the field
- [x] Planner: sub-tabs (Plan / This week / Time split / Settings); weekday availability is a 7-column grid instead of a wrapping row of inputs
- [x] Screening: confidence only. One 1-10 rating per subtopic, nothing mandatory, no rounds and no quiz
- [x] Screening quiz scores from older versions are no longer read as evidence
- [x] A self-rating is evidence at a discount: worth 3 question-equivalents, never counted as questions, and it can never reach Mastered on its own
- [x] Analytics: one plain-language headline (what is weak, what to start on) plus a 5-column table; the 12-column internals, study time and trends are folded behind disclosures
- [x] Dashboard and Planner rank by self-rating when nothing is measured, labelled as such
- [x] Danger-zone copy now states that reset restores all six worksheets and loses syllabus edits

## Sprint 7–8 — Coursework
- [~] Moved to Stage 3, Phase 3.5 (BSA Integ tracker). Planning interview still required.

## Extras (out of scope for core tracker)
- Out of scope: cloud sync, accounts, multi-user, push notifications, quizzes/question banks.

## Final task — Client-side OneDrive integration (PWA, GitHub Pages)
- [ ] Add `@azure/msal-browser` via CDN UMD (no bundler) for SPA auth (OAuth 2.0 + PKCE, no client_secret)
- [ ] Redirect-based login (`loginRedirect` / `handleRedirectPromise`) for standalone PWA windows
- [ ] Config: client ID from env/config; `redirectUri = origin + pathname` (localhost + GitHub Pages subpath)
- [ ] Scopes: `User.Read` + `Files.ReadWrite` (or `Files.ReadWrite.AppFolder`)
- [ ] Graph helper module: list (`/me/drive/root/children`), upload (`PUT …:/{filename}:/content`), download (`GET …/items/{id}/content`)
- [ ] Service worker `NetworkOnly` for `microsoftonline.com` and `graph.microsoft.com`
- [ ] UI: sign in/out status, file list, upload input, download buttons
- [ ] README section: Redirect URIs to paste into Microsoft Entra ID app registration

## Open decisions
- FAR TOS: resolved — official TOS sheet replaces the 139-file materials index (far-index.json deleted in v0.14.1; no longer seeded, cached, or shipped)
- TOS sheet totals: TAX rows sum to 62 while the sheet states 70, RFBT rows sum to 100 while it states 98. Weights are used as relative values, so this only under-weights the rows the sheet leaves unlabelled; left as recorded, not adjusted by hand.
- OneDrive scope: app folder vs full drive access; personal vs work/school account (affects consent) (user said "dont execute yet")