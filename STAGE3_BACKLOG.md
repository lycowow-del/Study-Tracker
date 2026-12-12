# Tickmark — Stage 3 Backlog

> **Archived planning record:** Stage 4 is now the active backlog. Carry-forward items and current designs are tracked in [STAGE4_BACKLOG.md](STAGE4_BACKLOG.md). The rest of this file is retained for history and traceability.

Source: "3rd development stage" plan. Stage 2 is complete through Sprint 7 (v0.16.0).
Status legend: `[x]` done, `[ ]` pending, `[~]` in progress.

## Guiding rules
- Keep the current architecture, UI style, module layout, and stored user data.
- Make focused changes. No rewrite, no destructive migration.
- Every release bumps `js/version.js` and the `VERSION` in `sw.js` together.
- Every new JS/CSS file goes into the `sw.js` `ASSETS` list.
- User uploads files by hand via GitHub; the agent never pushes or deploys.

---

## Phase 3.0 — Rename and housekeeping
- [x] Rename the app to **Tickmark** (it now holds three parts: CPALE tracker, Integ tracker, life/coursework).
- [x] Update `manifest.webmanifest` name and short name, `index.html` title, sidebar brand, README.
- [x] Keep existing storage keys and data. Only labels change.
- [x] Replace the stale "Sprint 7–8 planning interview required" line in `STAGE2_BACKLOG.md`.

## Phase 3.1 — Analytics engine audit and bug fix (document A–E)
Reference: "Study Tracker – Analytics Engine Audit and Bug Fix".

- [x] **A. Mastery evidence uses first attempts only.**
  - First attempts count toward `masteryQ` (20 questions) and `masteryA` (2 assessments).
  - Repeat attempts never add to the question or assessment thresholds.
  - Repeat attempts still add to the weighted score with the repeat discount.
  - One 10-question attempt, repeated, must stay "Too little evidence": 10 questions, 1 assessment.
- [x] **B. Keep decimal precision in self-rating rollups.**
  - Do not round the chapter average to a whole number.
  - Keep the arithmetic average through analytics; round only for display.
  - 8,9,10 → 9.0. 8,9,9 → 8.67.
- [x] **C. Difficulty filter keeps self-rating evidence.**
  - Easy / Medium / Hard keep matching assessment rows and applicable self-ratings.
  - Never include assessments from other difficulty levels.
  - Self-rating still fills uncovered subtopics, as the UI already says.
- [x] **D. Strict calendar-date validation.**
  - Reject impossible dates (2026-99-99, 2026-02-30, 2026-13-01).
  - Accept leap-year 29 February; reject it in other years.
  - Invalid dates must not create NaN scores or false Weak labels.
  - Cover imported and restored records.
- [x] **E. Local-time study windows.**
  - Use local calendar dates for today, the 7-day window, and the 30-day window.
  - Remove UTC `toISOString()` drift. Test in UTC+8.
- [ ] **Regression tests** for A–E (minimum cases listed in the document).
- [ ] Preserve all other analytics behaviour: weights, decay, half-life, thresholds, accuracy, unanswered handling, recent performance, velocity, consistency, retention, calibration, error share, aggregation, dashboard.

## Phase 3.2 — Analytics drill-down (shipped in 0.38.0)
- [x] In "Every subtopic", let a subtopic row expand to show its leaf rows.
- [x] Each leaf shows its own self-rating, notes ticks, and a small status chip.
- [x] Subtopic score stays the rollup of its leaves.
- [x] Flag weak leaves by the configured Weak cutoff, even when the subtopic average looks fine, and list them in "Start with".

## Phase 3.3 — Calendar tab audit and improvement
- [x] Audited the Calendar: study phases, current/next phase dates, missed work and exam countdown are shown.
- [x] Explain study phases and their relationship to the Planner; phase dates label the season while availability, classes and split settings determine hours.
- [x] Clarify the Calendar layout, add phase and Planner links, and label the master-calendar track filters explicitly.
- [x] Keep Planner links on missed items and study-phase panel.

## Phase 3.4 — Local link integration (office-links.js; complete in supplied build)
- [x] Add `office-links.js` with `toDesktopFileUri` and `isDesktopProtocolLink`.
- [x] Strip surrounding quotes from Windows "Copy as path".
- [x] Map .doc/.docx → `ms-word:`, .xls/.xlsx/.csv → `ms-excel:`, .ppt/.pptx → `ms-powerpoint:`, .pdf → `microsoft-edge:`.
- [x] Use these helpers in `links.js` so local paths are accepted and open the desktop app.
- [x] Anchor tags for desktop protocol links do not use `target="_blank"`.
- [x] `office-links.js` is in the service worker asset list; app/service worker versions are synced.

## Phase 3.5 — Second component: BSA Integ tracker
Interview answers (locked): same-app tab and database; one shared weekly hour budget (free hours = availability − classes); one calendar with filters; one shared 1–10 topic rating; classes are fixed busy time; 7-day and 2-week planner; classes repeat weekly for the term.

### Release A (0.22.0, shipped)
- [x] Separate window/section from the CPALE tracker, shared IndexedDB.
- [x] Editable Integ grade calculator per subject: components, weights, passing cut-off.
- [x] Raw percentage vs custom transmutation (editable base grade).
- [x] "What-if" target score for remaining exams.
- [x] Coursework pipeline: multistage checkboxes (Async/Pre-read, Prof Lecture, Reviewer Drill).
- [x] Traffic-light confidence tags (Weak, Fair, Mastered), mapped to the shared 1–10 rating.
- [x] Optional local OneDrive path via `toDesktopFileUri()`.
- [x] Class schedule per subject (day, start, end, room, term).

### Release B (0.23.0, shipped)
- [x] Unified to-do list, master calendar, and weekly planner on one tasks store.
- [x] Smart filters (Today, Overdue, By Subject); exam countdowns; 7-day and 2-week planner.
- [x] Classes on the calendar; free hours after classes feed the CPALE planner.
- [x] Shared hour budget across both trackers.

## Phase 3.5 fixes (0.24.0, shipped)
- [x] Quoted Windows path ("Copy as path") now opens in the desktop app instead of showing a warning.
- [x] Sidebar groups: CPALE, RESULTS, INTEG, SHARED (Study, Tasks), SETTINGS. Each group folds, and the fold is remembered.
- [x] One `track` field (`cpale` or `integ`) on assessments and study sessions. Rows without it count as CPALE, so old data and backups stay valid.
- [x] Track filter on Assessment History and on the Study log.
- [x] Integ Results tab: only Integ rows, with an average per result type.
- [x] Grade component "Fill from": a blank score uses the average of its logged Integ results. A typed score still wins.
- [x] Coursework tab removed. The `coursework` store and its data stay, and backups still include it.
- [x] Analytics counts every result, Integ included (user decision). The Track field can split the view later with no migration.

## Phase 3.6 — Third window: master calendar, journal, mood

### Calendar sync (user request, 2026-12-09)
- [x] The master calendar can be copied to Google Calendar with a **Google Calendar (.ics)** download. It includes tasks, assessments, classes, exam dates, term dates, the CPALE plan and the INTEG plan. You import the file once, then it shows on your phone.
- [x] One-way copy chosen for now. Two-way sync needs a Google sign-in and a server, so it is not built.
- [x] The app calendar stays the source of truth. Google Calendar is a mirror. Export again after big changes.

### Contradictions resolved in 0.25.0 (audit vs. Freebuild Brief)
- The audit suggested merging Planner and Calendar into one page with two tabs. The Freebuild Brief says keep them separate. **Decision: keep separate.** Do not merge.
- The audit suggested moving Study goals from Settings into Planner. The 0.25.0 build kept them in Settings. **Decision: leave in Settings for now.**
- The audit suggested one results table with a scope switch. The Freebuild Brief wants a dedicated INTEG results view. **Decision: keep the dedicated INTEG results tab.**
- [x] Master view on the Calendar page: the **All** filter mixes CPALE blocks, INTEG items, classes, tasks, assessments and personal events. No third page was needed.
- [ ] Add custom personal events.
- [x] Journal with a date, text and mood (1–5).
- [x] Mood tracker with a 14-day strip.
- [ ] Other recommended features after review.

## Phase 3.8.0 — Re-assess the two panels before adding a third (do this first)

### Freebuild Brief items shipped in 0.25.0 (2026-12-09)
- [x] Navigation order: Workspace, INTEG, CPALE, Personal, Results, Settings. Study, Tasks and Calendar in Workspace.
- [x] Rename Shared group to Workspace.
- [x] INTEG capitalised in nav, headings, tags and labels.
- [x] Screening renamed to Rate.
- [x] Syllabus: removed rating dropdowns, average badge and branch-copy control.
- [x] Real-life study blocks (2nd Sem & Early Access, Early Access + F2F Overlap, F2F Review) with add/remove.
- [x] CPALE exam date editable in Settings.
- [x] Daily hour budgets: CPALE floor, INTEG budget, per-week override, over-budget warning with trim action.
- [x] Quick-launch ▶ Focus from tasks and calendar entries.
- [x] INTEG study sessions appear in the shared Analytics study-time totals alongside CPALE sessions. Sessions add study time only; they do not count as assessment score evidence.

User, 2026-12-09: the design is getting confusing, so review the CPALE side and the Integ side before the third window.
- [ ] Walk through every CPALE page and write down what it is for, in one line each.
- [ ] Walk through every Integ page and do the same.
- [ ] Find the overlaps: shared tasks, shared calendar, shared rating, shared study hours, results in two places.
- [ ] Find the duplicates: the same field or number shown on two pages.
- [ ] Decide what moves, what merges, what goes. No new features in this step.
- [ ] Check the sidebar after the changes: WORKSPACE, INTEG, CPALE, PERSONAL, RESULTS, SETTINGS still make sense.
- [x] Audit written: see `STAGE3_AUDIT.md` (one line per page, overlaps, duplicates, synergies, redundancies, and the move/merge/go list).
- [ ] Decide the four questions at the end of the audit, then do the moves and merges as 3.8.0 fixes.
- [ ] Then build 3.8 with a clear map of both panels.

### Release 0.26.0 (2026-12-10)
- [x] Replace the last visible "Screening" labels with "Rate" (analytics, dashboard, Settings, backup labels).
- [x] Capitalise INTEG in the brand, track filters, planner note, Tasks page, grade page and task form.
- [x] Narrow width: study block headers wrap cleanly, with the action buttons on their own line.
- [x] No stray "null" text remains on the Syllabus page.

### Known UI defects (user screenshot, 2026-12-09)
- [x] Syllabus file row: the purple **Open** button overlaps the link text/field. The link now shrinks and the button keeps its own space (0.25.1).
- [x] Syllabus group count is ambiguous. It now reads "0/5 items · TOS 13" (0.25.1).
- [x] Check the same row layout at narrow widths, so the Open button does not cover the link (0.25.1).
- [x] Remove the stray "null" text under the Syllabus filter row (0.25.1).

## Phase 3.8 — Integ gets its own calendar and planner (user priority, 2026-12-09)
Reason: university (Integ) performance is the first priority. CPALE comes after it in the day, not before.

Locked hour rule (user, 2026-12-09): weekly hours = **classes + Integ allocation**. Whatever is left after both goes to CPALE. So Integ is filled first and CPALE takes the remainder, because the university comes first.
- Classes are fixed busy time and are not study time.
- The Integ allocation is the time the Integ planner hands out for Integ subjects.
- The CPALE planner only sees what remains. It never plans over class time or over an Integ block.
- One database and one shared budget. The views differ; the hours are one pool.

### 3.8.1 INTEG to-do list (inside the INTEG page) — shipped in 0.27.0
- [x] An INTEG-only to-do list on the INTEG page. It reads the shared `tasks` store with `kind: 'integ'`.
- [x] Add, tick and remove a task without leaving INTEG.
- [x] Group by due date: Overdue, Today, This week, Later.
- [x] Keep the shared Tasks page as the combined view. One store, two views. No second copy of the data.

### 3.8.2 INTEG calendar (upcoming work and deadlines) — shipped in 0.28.0
- [x] A month view inside INTEG, separate from the CPALE Calendar.
- [x] Look: a normal month grid (weeks as rows, days as cells) with a count in the cell, like Notion Calendar. Click a day to see its full list.
- [x] The to-do list and the calendar are two views of one `tasks` store. A tick on the calendar is the same tick as on the list.
- [x] **Assessments are events, not tasks**. A quiz or any university assessment is a dated event with its subject, type and track. You log the performance on the event, and it goes to the Results tab, which feeds the grade calculator.
- [x] Calendar events come from `assessments` (`track: integ`), plus class times and INTEG deadlines. Work you tick by hand stays in `tasks`.
- [x] Clicking an assessment event opens it: type the score if it is done, or leave it as an upcoming deadline.
- [x] Two states on an assessment: **scheduled** (date, subject, type, no score) and **scored**. The calendar shows both. Results and the grade calculator use scored ones only, so an upcoming quiz never counts as zero.
- [x] Undated tasks sit in an **Unscheduled** strip next to the month, not in a day cell.
- [x] Shows: class times, INTEG deadlines, class deadlines (quiz, departmentals, mock boards), exam dates, and term dates.
- [x] Default filter is INTEG only. A CPALE switch exists but is not the default.
- [x] Reads the same `tasks`, `classes`, `integ` and `assessments` stores. Track `integ` decides what shows.
- [ ] Link to the master calendar in Phase 3.6. The master calendar stays the only page that mixes both.

### 3.8.3 INTEG planner (set study time by availability) — shipped in 0.29.0
- [x] A planner inside INTEG that fills the free hours left after classes.
- [x] Rules: classes are fixed busy time. INTEG gets its allocation first, then CPALE takes the remainder.
- [x] User sets the order (for example FAR, then AFAR, then RFBT ...) or lets the app rank by the weakest result in INTEG Results.
- [x] Shows what subject to study, on which day, for how long. Rounds to whole 5-minute steps.
- [x] A week view and a 2-week view, the same horizon as the CPALE planner.
- [x] CPALE planner keeps its own plan. Saved CPALE minutes are subtracted, and the CPALE floor stays free, so the two plans do not claim the same hour twice.
- [x] Manual per-day hours for CPALE and INTEG, with Auto and Manual split modes (0.37.0).

#### CPALE minimum (user decision, 2026-12-09)
CPALE keeps a floor, so the boards are never pushed to zero when Integ work expands.
- [x] Editable CPALE minimum time per day and per week (0.37.0).
- [x] Editable defaults: 1 h/day and 5 h/week (0.37.0).
- [x] Auto and Manual modes; Auto protects the CPALE minimum, while Manual uses the hours entered for each track (0.37.0).
- [x] Planner shows free hours after classes, CPALE and INTEG targets, and weekly shortfalls (0.37.0).
- [x] Over-budget warning offers explicit trim choices in Manual mode; Auto trims INTEG to protect CPALE (0.37.0).
- [x] The weekly view reports CPALE minimum shortfalls when availability and classes make the target unreachable.

### 3.8.4 Shared calendar rule after 3.8
- [x] Resolved by the one-master-calendar decision (3.8.6): All is the default, with explicit CPALE-only and INTEG-only filters.
- [x] Resolved by the one-master-calendar decision (3.8.6): the separate INTEG calendar was removed; use the track filters.
- [x] The Workspace Calendar is the single master calendar and can show both tracks.

## Phase 3.8.5 — Your notes numbering and the official TOS weights (user decision, 2026-12-10)
User decision: the FAR tree in `LECPA_TOS_Topics_and_Items-v2_my.xlsx` is **final**. It follows the lecture notes and the subtopic level used in INTEG and the review centers. It will not match the BOA TOS arrangement.

- [x] FAR keeps the user's refs and groups exactly. Do not renumber, merge or re-sort FAR to match BOA.
- [ ] The user's tree is the main Syllabus tree for FAR. The official BOA TOS is a **reference table only**, not a second editable tree.
- [ ] Keep the official TOS weights in a separate stored table (`data/tos-official.json` or a settings record).
- [ ] Add a mapping table: each user group points to one or more official TOS topics, with a weight share.
- [ ] A group may mix official topics. The user enters the split by hand; the app does not guess.
- [ ] Planner uses the mapped weight in the existing topic-weight formula. Unmapped groups fall back to the parent weight, then to 1, and show a warning.
- [ ] Show a read-only **TOS weights** panel with the official table and mapping coverage. Do not add a second editable Syllabus tab.
- [ ] Other subjects keep the BOA tree until the user finishes their own numbering for that subject.
- [ ] Import FAR only after the mapping screen exists, so no tick or note is lost.

### Open questions for 3.8
- [ ] Does an Integ plan hour also count as CPALE study in Analytics, or only as Integ study?
- [ ] How is the Integ share set when not manual: a fixed number of hours per week, a percentage of free hours, or the time needed for the next Integ deadline?

## Phase 3.8.6 — Pre-launch UI overhaul (user notes, 2026-12-10) — shipped in 0.31.0
See `STAGE3_AUDIT.md` section 20 for the recorded notes and section 21 for what shipped.

- [x] **Mood = emoji.** The 1–5 words are now emoji faces. The stored 1–5 values are unchanged.
- [x] **Journal history = collapsed.** Each entry shows the date and mood; the body opens on click.
- [x] **Master calendar can add work.** Add a task and add a personal event from the Calendar. Tick a task there. The Focus link stays.
- [x] **Month and 2-week views.** One switch on the one Calendar.
- [x] **Remove the task/To-do duplicate.** The INTEG To-do tab is gone. The Tasks page has a track filter and owns the list.
- [x] **One calendar.** The INTEG Calendar tab is gone. The Workspace Calendar is the only calendar.
- [x] **One planner.** The INTEG Planner and Week tabs are gone. The Workspace Planner has a CPALE scope and an INTEG scope, with the existing hour logic.
- [x] **Personal filter is filled.** Custom personal events can be added from the Calendar and from Personal. They show under the Personal filter.
- [x] **`.ics` export** includes personal events.
- [x] **Planner is editable.** Suggested and saved items can be edited by hand. Manual per-day CPALE and INTEG hours are also available (0.37.0).
- [ ] **Fix the other duplicates:** Calendar recovery vs Tasks overdue, Settings goals vs planner availability, Rate vs Syllabus rating, assessment types vs grade components.

## Phase 3.8.7 — One allocation rule and manual plan edits — shipped in 0.32.0
Recorded from the user architecture review, 2026-12-10.

- [x] **One allocation function.** `allocateDay()` in `planner.js` is the only place that computes availability, classes, free time, INTEG request, CPALE floor, planned hours, targets and over-budget.
- [x] **Floor is protected.** INTEG gets the smaller of its request and the room above the CPALE floor. A saved CPALE plan also reserves its own hours. The CPALE Planner and the INTEG Planner use the same result.
- [x] **One over-budget warning.** The Planner reads `overBudget` and `shortfallMin` from the same function. It no longer has its own calculation.
- [x] **Weekly INTEG override is explicit.** The setting now says it is a daily value applied to every day in the week.
- [x] **Manual plan edit.** Suggested CPALE items and suggested INTEG days can change minutes, change subject, or be removed before saving. Saved plan items can change minutes too.
- [x] **Assessment index.** Schema 8 adds an `assessmentId` index on `assessmentRows`. Save and purge read only the rows for one assessment.
- [ ] **Recommendation ownership.** `reco.js` decides priority. Overview shows the top 3. Planner turns priority into work. Analytics explains why a topic is weak. Recorded, not refactored yet.
- [ ] **Shared assessment infrastructure.** One store and one calculation stay the rule. INTEG Results is a presentation of shared results. Recorded, not refactored yet.
- [ ] **Interfaces stay thin.** Every page applies filters and presentation only. Shared engines do the calculation. This is the target for later cleanup.

## Phase 3.10 — INTEG per-subject tracker (user spec, 2026-12-10)
Source: the user's three-view structure. Performance is **quizzes only**. The "wave" idea is dropped.

### Rules
- One INTEG tree lives in `nodes` with `track: 'integ'`. Rows without `track` stay CPALE.
- One result store. A quiz score is an `assessments` row with `track: 'integ'`. No second copy.
- Topic ticks live in `progress` on the topic row. No new store. No schema bump.
- The INTEG syllabus starts empty. The user builds it. Nothing is seeded.

### Phase 1 — Tree, checklist, coverage (scope for 0.33.0)
- [ ] Add `track` to nodes. Old rows read as CPALE.
- [ ] One `nodesFor(subject, track)` helper. Analytics, Planner, Syllabus and Rate filter by track, so INTEG FAR never shows under CPALE FAR.
- [ ] In-place editor in the Tracker tab: add chapter, add topic, rename, remove, and paste many topics at once.
- [ ] Three stage boxes on each topic: **Notes**, **Theory**, **Drills**. (User decision: one drill pass. No second, timed pass.)
- [ ] **Discussed** box that stamps a date. The date is editable.
- [ ] Confidence 1–10 (Low 4 or less, Medium 5–7, High 8 or more).
- [ ] Weighted mastery: Notes 20%, Theory 30%, Drills 50%. Show the formula next to the number.
- [ ] Coverage is separate from quiz scores. A topic can be covered with no quiz yet.
- [ ] Spaced-review flag: Low confidence, or last reviewed more than 14 days ago.

### Phase 2 — Quiz log, dashboard, trend (shipped in 0.36.0)
- [x] Quiz table per subject: name, date, score, change vs last quiz, weakest topic.
- [x] A `+ Log quiz` button pre-fills the assessment form (subject, track INTEG, type Quiz) and offers only that subject's INTEG topics as score rows.
- [x] **Master Subject Dashboard** is the default INTEG tab: one row per subject with mastery, quiz average, trend and a focus alert.
- [x] **Exam & Drill Log** lives inside the Results tab (user decision: put the log in Results, do not add a fifth tab).
- [x] Primary error reason is the largest mistake count already entered on the assessment.
- [x] Trend line per subject with a 75% passing target as a dashed line.
- [x] Focus alert order: drills behind, weakest quiz, theory behind, notes behind, on track. Editable phase coverage alerts when a phase trails average phase coverage by more than 15 points.

### Decisions for 3.10 (user, 2026-12-10)
- [x] The INTEG subjects are the same six codes: FAR, AFAR, RFBT, TAX, AUD, MAS.
- [x] One drill pass only. The 50% belongs to Drills. No second, timed pass.
- [x] The Exam & Drill Log goes inside the Results tab.
- [x] The Master Subject Dashboard becomes the default INTEG tab.

### Shipped in 0.33.0
- [x] `track` on nodes; `nodeTrack()` and `nodesFor()` helpers; `screenGroups()` defaults to CPALE.
- [x] CPALE Syllabus, Rate, Analytics, Planner, Study and the assessment row picker ignore INTEG rows.
- [x] Tracker tab with in-place chapter and topic editing, rename, remove and paste.
- [x] Notes, Theory, Drills boxes; discussed date; 1–10 confidence; per-topic weighted score.
- [x] Weighted mastery, per-phase coverage bars, review flag (Low confidence or 14+ days).
- [x] Unit tests in `tests/integ-topics.test.mjs`; smoke checks in `_smoke/check-s6.mjs`.

## Phase 3.9 — Shared data server (last; user decision 2026-12-10)
Goal: the laptop and the phone share the same data and changes. Do this **last**, after the app features and the Testbank.

- [ ] Choose the backend. Free tiers fit 1 user and 3 users: Supabase or Firebase. A small VPS is about $5 a month and does not change with 3 users.
- [ ] Add a login or a private device link, so only you can read the data.
- [ ] Move the local data model to a shared database, or add a sync copy. Keep IndexedDB for offline use.
- [ ] Add a sync layer: push local changes, pull remote changes, retry when offline.
- [ ] Set conflict rules for edits made on two devices at the same time.
- [ ] Keep HTTPS and automatic backups.
- [ ] Check the free-tier limits and the pause policy before the first real use.
- [ ] Google Calendar auto sync can be added after this, with the Google API. It is not part of the first server step.

Cost note: 1 user = no payment on a free tier. 3 users = still no payment; the data is small. Pay only for a custom domain, a paid backup plan, or your own VPS.

## Phase 3.7 — Testbank (needs Gemini API key and a service decision)
- [ ] Upload a test file.
- [ ] Sort and tag questions with the Gemini API.
- [ ] Generate a quiz by one topic, a mix of topics, or a whole subject.
- [ ] Download the quiz as a standalone HTML file.

---

## Next deliverables (plan, 2026-12-09)
Order follows the audit: fix the current pages first, then add the Integ views, then the master calendar and Google Calendar sync.

| Release | Scope | Why now |
|---|---|---|
| **0.25.1** | Syllabus row layout: stop the Open button overlapping the link. Clarify the TOS count label. | Small bug from the screenshot. No new features. |
| **0.26.0** | Finish the Phase 3.8.0 clean-up that 0.25.0 did not cover: remove dead code, align labels, check narrow widths. | Keeps the panels clear before new screens. |
| **0.27.0** | 3.8.1 Integ to-do list inside the Integ page. Reads the shared `tasks` store. | First Integ view. Small and low risk. |
| **0.28.0** | 3.8.2 Integ month calendar: month grid, count per day, click a day, scheduled vs scored assessments, Unscheduled strip. | Needed before the Integ planner. |
| **0.29.0** | 3.8.3 Integ planner: Integ allocation first, CPALE floor second, Auto or Manual, overlap guard. | The main Integ feature. |
| **0.30.0** | 3.6 master calendar (scope All), Google Calendar mirror, journal, mood. | Last, because it depends on the calendars above. |
| **0.30.1** | Fix the stale Calendar block guide. Close the old backlog items that are already done. | Small truth fix before new work. |
| **0.31.0** (done) | One calendar (month / 2-week), add task and event, one planner with two scopes, one task surface, emoji mood, collapsed journal. | User notes, 2026-12-10. |
| **0.32.0** (done) | Manual edit of the suggested and saved plan; one allocation rule; assessment-row index. | The floor and the warning now use one calculation. |
| **0.33.0** | INTEG tracker, phase 1: `track` on nodes, in-place topic editor, Notes/Theory/Drill 1/Drill 2 ticks, discussed date, weighted mastery, coverage, review flag. | The university comes first. The tree must exist before quiz scores can attach to topics. |
| **0.34.0** | INTEG tracker, phase 2: quiz table, Master Subject Dashboard, Exam & Drill Log, trend line, focus alerts. | Uses the tree from 0.33.0 and the results that are already logged. |
| **0.35.0** | Manual availability per day for CPALE and INTEG. | The plan can be edited, but the day's available hours are still a weekly default. |
| **0.36.0** | INTEG dashboard, quiz and exam logs. | Subject-level visibility and tracking. |
| **0.37.0** | Strict date handling, CPALE minimums, daily Auto/Manual split, and Calendar phase/filter clarity. | Close 3.1 D/E, 3.8.3 planner controls and the 3.3/3.8.4 Calendar review. |
| **0.38.0** | Analytics leaf drill-down, leaf status and notes ticks, with weak leaves in Start with. | Make the chapter rollup explain which underlying subtopics need attention. |
| **3.7** | Testbank, after the Gemini key is saved. | Needs an API key. |
| **3.9** | Shared data server and device sync. | Last. Do it after the app is stable. |

Definition of done for each release: versions synced, `sw.js` assets updated, smoke and model checks pass, flat zip packed.

---

## Reminder after Tickmark is finished
- [ ] **Wrong GitHub repo.** Uploads went to a different repo, so the CI build there is broken. Move the flat upload to the intended repo, then confirm the Pages deploy. This is not an app bug.

## Open decisions
- Tickmark: confirm the exact display name and tagline.
- Analytics order: ship A–E first, then the drill-down, or combine them in one release?
- Calendar: which block facts and planner links matter most to you?
- Integ tracker: shared calendar and study-hour rules (interview).
- Testbank: Gemini API key saved as a project secret; confirm the model and file types.
- OneDrive (from Stage 2): app folder vs full drive; personal vs work/school account.

---

## Proposed design (2026-12-11): Workspace INTEG Planner, Active Recall, and in-app notes

**Status: planning only. Do not implement until the user explicitly asks to build.** This section records the decisions and preliminary design discussed with the user so a different builder/model can continue consistently. Items marked "open" are not settled; do not silently choose a behavior for them.

### Existing behavior and boundaries

- The INTEG tracker is already in Phase 3.10. Its default phase weights are Notes 20%, Theory 30%, Drills 50%; weights can be changed per subject and the phase score is normalized by the sum of the configured weights.
- `subjectMastery()` is the simple average of that subject's topic phase scores. The INTEG-page Study Plan uses tracker mastery when topics exist, falls back to the arithmetic average of logged INTEG result percentages when there are no tracker topics, and selects unfinished topics by review flag and then lower tracker score.
- The Workspace Planner's separate INTEG plan currently ranks subjects by the arithmetic average of logged INTEG assessment percentages only. It does not currently use INTEG tracker phase scores, topic-level weaknesses, or a spaced-recall due schedule. Subjects without results retain the user's saved subject order.
- The existing tracker "Review" flag (low confidence or idle for 14+ days) is a reminder, not a spaced-repetition schedule. Keep it distinct from the new dated Recall queue.
- Phase 3.7 Testbank is for importing/question sorting and generating quizzes. Active Recall compares the user's free-response with their own notes; do not treat these as the same feature or duplicate Testbank work.
- The existing Notes phase means "I wrote/made notes." It must not be changed to mean "I read notes," "I recalled this," or "Gemini checked this." Recall history is separate from Notes/Theory/Drills ticks.

### Phase 3.11 - Consolidate the INTEG Planner in Workspace

**Goal:** Keep one INTEG plan surface, under Workspace Planner -> INTEG plan. Use it as the shared place for INTEG study blocks and future Recall blocks. Remove or redirect the duplicate planner controls inside the INTEG page after preserving its tracker and any saved plan items/settings.

#### Shared time allocation (preserve and close the known edge case)

- Keep one shared daily time pool: available study hours minus fixed INTEG class hours within the class term.
- Keep the existing CPALE protection: default editable CPALE floor is 1 hour/day and 5 hours/week. In Auto mode, protect the daily floor and weekly target first, reduce the INTEG request if needed, then assign remaining free time to CPALE. Report honestly when classes/availability make the weekly target impossible.
- In Manual mode, read the user's per-day CPALE and INTEG requests, cap actual targets to free hours, and show an explicit over-budget warning with trim choices. Do not silently rewrite the user's requests.
- Fix validation so the warning and targets include actual uncompleted saved plan-item minutes after the user edits them, including INTEG items. Current allocation exposes `integPlannedMin`, but its over-budget check is based on the INTEG request; an edited saved INTEG item can exceed the request without being included in that check.
- Recall blocks consume minutes from the existing INTEG allocation. Do not add a second Recall hour budget or double-book time.
- User does not study Sundays. Set Sunday study availability to 0 for this user's plan and do not generate study/Recall blocks on Sunday. If a Recall becomes due on Sunday, move it to Monday. Existing default plan availability currently has 2 hours on Sunday; do not assume the current app already enforces the user's rest day.

#### INTEG priority and topic selection (preliminary rule)

1. A topic the user manually pins/chooses for an urgent quiz (for example, a quiz tomorrow) can override automatic ordering. This choice uses the same INTEG minutes; it does not mark any skipped due Recall complete.
2. Otherwise, schedule overdue Recall topics first, oldest due date first, then Recall topics due today. If several are due on the same date, use lower tracker mastery as the tie-breaker.
3. Fill remaining INTEG minutes with the topics needing the most work according to current tracker mastery: lower weighted phase score first. Keep per-topic Notes/Theory/Drills weights and per-subject settings; do not invent a new phase-weight system.
4. Use recorded INTEG quiz/result evidence and topic-linked mistakes as secondary evidence/tie-breakers when tracker scores are close. If a subject has no tracker topics, fall back to its logged INTEG result average. Preserve the user's configured subject order as the final tie-breaker.
5. A missed Recall remains overdue; it is not a failed answer and does not advance its interval. Recompute its next due date only after the user completes a Recall and rates it.

The exact numeric blend between tracker mastery and quiz results is **open**. The current recommendation is a transparent priority order rather than an arbitrary combined percentage: user-pinned urgent topic, due Recall, tracker weakness, quiz evidence, saved order.

### Phase 3.12 - INTEG Active Recall and in-app notes reader

**Scope:** INTEG topics first. Keep the feature local-first where possible and separate it from CPALE until the user requests expansion.

#### Recall session flow

- Add a Recall action to each INTEG topic and a due-Recall list in the Workspace Planner's INTEG view. The list is a reminder/queue, not a lock: the user can start Recall for any topic, including one needed for a quiz tomorrow.
- On start, show the topic and a free-response box. Do not expose the reference notes before the user submits their answer; this is the attempt from memory.
- After submission, show the associated source document in the PWA and offer Gemini comparison. Feedback should distinguish supported/correct points, important omissions, and inaccurate claims, and point back to the relevant source page/heading when possible.
- Ask the user to rate the attempt: **Forgot**, **Partly remembered**, or **Got it**. Save the attempt, rating, source reference and date separately from the Notes/Theory/Drills phase ticks.
- Do not turn Recall completion into a Notes tick. Do not treat a Gemini similarity score as a CPALE/INTEG quiz score or silently modify the user's existing mastery data. Whether Recall evidence later contributes to Analytics mastery is an open decision; initially use it only for Recall scheduling and display it separately.

#### Fixed start and adaptive intervals

- Interpret the user's fixed start as: first Recall on Day 0, next due on Day 1, next due on Day 3 (calendar-day targets: Day 0 -> Day 1 -> Day 3). Keep these first two due checkpoints fixed; do not let mastery change them.
- After the Day 3 Recall, let the app choose the next interval (for example 7 days, then longer/shorter as appropriate) using both the user's rating and current tracker/Analytics mastery. The interval is calculated from the actual completed Recall date, not from a missed due date.
- Do not schedule Recall on Sunday. A due date on Sunday moves to Monday. If a due Recall is missed, leave it overdue and put it at the top of the next study day's queue; missing a day is not equivalent to rating "Forgot."
- A manual urgent-topic choice can take the current INTEG block. Keep any due Recall overdue for the next available study day rather than marking it done or deleting it.
- **Open:** exact post-Day-3 interval ladder/formula; how Forgot/Partly remembered/Got it alter the interval after Day 3; and whether a Forgot/Partly rating during the fixed Day 1 or Day 3 checkpoints creates an extra early retry. Do not change the fixed Day 1/Day 3 checkpoints without the user's decision.

#### Document access, in-app display and storage

- The app should display supported PDF and DOCX notes inside the PWA rather than opening Microsoft Office. Let the user attach either an accessible document URL or a local file. A pasted local path string by itself does not grant a browser app permission to read the file; require an explicit file selection/import or a supported granted file handle. For remote URLs, handle CORS/authentication failures clearly and offer local file selection as a fallback.
- Do not bundle the user's notes into the app source, app ZIP, or GitHub repository. Keep reader code in the build and note documents in a separate user-owned local library/source.
- Candidate browser implementation: PDF.js for PDF display/text extraction and a DOCX-to-HTML/text reader such as Mammoth.js. This is a preliminary technology choice, not a lock. Scanned/image-only PDFs require OCR; make that limitation clear or treat OCR as a separate later scope.
- For AI comparison, extract relevant text in the browser and send only the selected topic's relevant notes text plus the user's submitted response when they press Compare. Do not upload the whole document by default. Opening/reading the document alone should not send its content to Gemini.
- Storing a copy in browser IndexedDB is optional, separate from the app build, and uses browser/device storage approximately in proportion to imported file sizes. Offer file removal and a visible storage estimate if copies are supported. Decide whether source files are included in backup/export; do not silently add large note blobs to the existing JSON backup.
- **Open:** choose between reselecting/granting access to the original local file and opt-in local import for reliable offline use; decide how topic-to-document/page references are stored; decide OCR scope; determine what survives backup/restore.

#### Gemini connection and privacy

- Gemini is the intended comparison provider. The browser should send only the submitted answer and relevant extracted source passages, after explicit user action, and show which source was used.
- Do not place a Gemini API key in public client-side PWA code or a GitHub ZIP. Use a server-side secret through the project's existing Gemini service/proxy or decide on a small backend for this feature. Reuse a single Gemini integration with Testbank where practical; do not create a second exposed client key.
- **Open:** select/confirm the Gemini model, secure endpoint/hosting and cost limits. If no secure endpoint is available, document the limitation rather than embedding a secret in the PWA.

### Patch already prepared (not yet confirmed uploaded/deployed)

- The launch-feedback patch `integ-launch-feedback-patch.zip` contains only `css/integ.css` and `js/integ-view.js`: widen/clarify phase-weight controls and add a CPALE-syllabus group dropdown for adding INTEG topics, while retaining custom and paste entry. Do not rebuild these changes unless the user reports the patch was not applied or asks for revisions.

### Acceptance checklist for the future build

- Workspace contains one consistent INTEG plan; tracker topics/mastery, quiz evidence, Recall due dates, Sunday rest and manual urgent-topic override follow the rules above.
- Daily actual plan minutes plus classes never exceed the configured available hours without an explicit warning; edited saved items are included in the check. CPALE minimum/weekly shortfall behavior remains visible and accurate.
- Day 0/Day 1/Day 3 Recall sequence, post-Day-3 adaptive interval, Sunday rollover, missed-day backlog and manual override each have explicit model tests.
- Notes/Theory/Drills ticks and the meaning of Notes are unchanged by Recall.
- PDF/DOCX display works in-app; original files are not bundled in the source ZIP; Gemini receives no document content before Compare and only receives the intended relevant text plus response. API secrets are not in the client bundle.
- Preserve existing user data and provide migration/backup behavior for any new Recall metadata or optional document library before release.
