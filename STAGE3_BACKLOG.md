# Tickmark — Stage 3 Backlog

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

- [ ] **A. Mastery evidence uses first attempts only.**
  - First attempts count toward `masteryQ` (20 questions) and `masteryA` (2 assessments).
  - Repeat attempts never add to the question or assessment thresholds.
  - Repeat attempts still add to the weighted score with the repeat discount.
  - One 10-question attempt, repeated, must stay "Too little evidence": 10 questions, 1 assessment.
- [ ] **B. Keep decimal precision in self-rating rollups.**
  - Do not round the chapter average to a whole number.
  - Keep the arithmetic average through analytics; round only for display.
  - 8,9,10 → 9.0. 8,9,9 → 8.67.
- [ ] **C. Difficulty filter keeps self-rating evidence.**
  - Easy / Moderate / Hard keep the matching assessment rows and applicable self-ratings.
  - Never include assessments from other difficulty levels.
  - Self-rating still fills uncovered subtopics, as the UI already says.
- [ ] **D. Strict calendar-date validation.**
  - Reject impossible dates (2026-99-99, 2026-02-30, 2026-13-01).
  - Accept leap-year 29 February; reject it in other years.
  - Invalid dates must not create NaN scores or false Weak labels.
  - Cover imported and restored records.
- [ ] **E. Local-time study windows.**
  - Use local calendar dates for today, the 7-day window, and the 30-day window.
  - Remove UTC `toISOString()` drift. Test in UTC+8.
- [ ] **Regression tests** for A–E (minimum cases listed in the document).
- [ ] Preserve all other analytics behaviour: weights, decay, half-life, thresholds, accuracy, unanswered handling, recent performance, velocity, consistency, retention, calibration, error share, aggregation, dashboard.

## Phase 3.2 — Analytics drill-down (our pending Sprint 8 item)
- [ ] In "Every subtopic", let a subtopic row expand to show its leaf rows.
- [ ] Each leaf shows its own self-rating, notes ticks, and a small status chip.
- [ ] Subtopic score stays the rollup of its leaves.
- [ ] Optional: flag a weak leaf even when the subtopic average looks fine, and list it in "Start with".

## Phase 3.3 — Calendar tab audit and improvement
- [ ] Audit what the Calendar page does now: study blocks (three real-life phases since 0.25.0), days in the running block, missed work, exam countdown.
- [ ] Explain the real-life blocks (2nd Sem & Early Access, Early Access + F2F Overlap, F2F Review) in the UI and how they drive the Planner.
- [ ] Improve usability and design; apply the Figma direction.
- [ ] Keep the Planner link (missed items, block dates).

## Phase 3.4 — Local link integration (office-links.js)
- [ ] Add `office-links.js` with `toDesktopFileUri` and `isDesktopProtocolLink`.
- [ ] Strip surrounding quotes from Windows "Copy as path".
- [ ] Map .doc/.docx → `ms-word:`, .xls/.xlsx/.csv → `ms-excel:`, .ppt/.pptx → `ms-powerpoint:`, .pdf → `microsoft-edge:`.
- [ ] Use these helpers in `links.js` so local paths are accepted and open the desktop app.
- [ ] Anchor tags for desktop protocol links must not use `target="_blank"`.
- [ ] Add `office-links.js` to `sw.js` `ASSETS`; bump versions.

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
- [ ] Cross-crediting of INTEG study sessions into CPALE analytics (already yes for assessments; sessions still to verify).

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
- [ ] Manual per-day hours for each side (Auto is done; Manual is still open).

#### CPALE minimum (user decision, 2026-12-09)
CPALE keeps a floor, so the boards are never pushed to zero when Integ work expands.
- [ ] A **minimum CPALE time** setting: hours per day and hours per week. Both editable.
- [ ] A sensible default on first run (suggest 1 h/day, 5 h/week), clearly marked as editable.
- [ ] Two modes: **Auto** (the app splits free hours: CPALE floor first, then Integ takes the rest up to its share) and **Manual** (you type the hours for each side yourself).
- [ ] Show the split before saving: available − classes = free; then CPALE minimum, Integ allocation, leftover/unallocated.
- [ ] If the minimum plus the Integ allocation is more than the free hours, warn and ask which side to cut. Never silently break the floor.
- [ ] The floor is a target, not a lock: classes and real life can push it, and the week view then shows the shortfall honestly.

### 3.8.4 Shared calendar rule after 3.8
- [ ] CPALE Calendar shows CPALE items by default, with an Integ switch.
- [ ] Integ Calendar shows Integ items by default, with a CPALE switch.
- [ ] Master Calendar (3.6) shows everything.

### Open questions for 3.8
- [ ] Does an Integ plan hour also count as CPALE study in Analytics, or only as Integ study?
- [ ] How is the Integ share set when not manual: a fixed number of hours per week, a percentage of free hours, or the time needed for the next Integ deadline?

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
