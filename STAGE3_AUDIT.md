# Tickmark — Phase 3.8.0 panel re-assessment

Date: 2026-12-09. Purpose: review both panels before a third window is added.
Frame: Tickmark is a **personal productivity/tracker app with built-in analytics**.
Inputs go in, numbers come out, and the same hour cannot be spent twice.

Model to keep in mind:

```
INPUTS                        ENGINES                     OUTPUTS
Syllabus (what to learn)      Analytics (how strong)      Today / Overview
Assessments (what you scored) Grade (Integ)               Calendar
Classes + term (busy time)    Planner (what to do next)   Integ planner
Tasks (what to do)            Study log (what you did)
```

Rule for this audit: if two pages show the same number or edit the same field,
one of them owns it and the other only reads it.

---

## 1. One line per page — CPALE panel

| # | Page | One line |
|---|------|----------|
| 1 | Overview (Command Center) | Today's screen: countdown, study time vs plan, readiness per subject, next actions, weakest subtopics, recent results. |
| 2 | Syllabus | The source list: topics, subtopics, ticks, 1–10 rating, notes link, comments, flags, exam weight. |
| 3 | Planner | Turns availability and study blocks into dated work per subtopic; saves the plan; shows missed work. |
| 4 | Calendar | One timeline of study blocks, classes, tasks and the exam countdown, with filters. |
| 5 | Screening | Fast 1–10 self-rating per subtopic; feeds Analytics as light evidence. |
| 6 | Assessment History | Logs a result with per-subtopic breakdown, mistakes, expected vs actual, attempt number. |
| 7 | Analytics | The read-out: readiness, weak areas, hours, accuracy, every subtopic. |
| 8 | Settings | Storage, flags, removed items, analytics knobs, screening cut-offs, study goals, study blocks, error log. |
| 9 | Assessment types (hidden) | Names and entry mode for each kind of practice work. |
| 10 | Data Management (hidden) | Backup, export, restore, danger zone. |

## 2. One line per page — Integ panel

| # | Page | One line |
|---|------|----------|
| 11 | Integ · Grade calculator | Components, weights, cut-off, transmutation, what-if target, fill-from average. |
| 12 | Integ · Results | Integ-only results with an average per result type. |
| 13 | Integ · Class schedule | Weekly classes plus term dates, and hours per subject per week. |
| 14 | Integ · Week | Seven days: classes, free hours, Integ tasks due. |
| 15 | Tasks (shared) | One to-do list for CPALE, Integ and personal work. |

---

## 3. Overlaps — the same job in two places

1. **Results exist in three views.** Assessment History, Integ Results and Overview
   "Recent results" all read the `assessments` store. Three tables, three code paths.
2. **Calendar and Planner both put study on a day.** Calendar shows it, Planner edits it.
   Two pages, one job, and the user must jump between them.
3. **Integ Week and Planner both compute free time after classes.** Week has no save;
   Planner saves. Same `freeHours` function, two screens.
4. **Study link lives in two places.** Syllabus row link and the old Coursework link
   (Coursework is gone, but the Syllabus link and the Study session note are still separate).
5. **Classes appear twice.** Class schedule lists them; Calendar also shows them.
6. **"What to study next" is answered three times.** Overview "Next actions",
   Planner "suggested", Analytics "start with".
7. **Two ways to set weekly hours.** Settings "Study goals (weekly minutes per subject)"
   and the Planner availability hours.
8. **Two naming systems for work type.** Settings "Assessment types" and Integ "grade components"
   describe the same thing (quizzes, departmentals, mock boards) and are not linked.
9. **Rating in two inputs.** Screening table and the Syllabus row rating. Both write the same field.

## 4. Duplicates — worth deleting, not merging

- The **Integ Results table** duplicates the Assessment History table. It is a filter plus an
  average. Recommendation: keep the *view* (it feeds the grade), remove the *second table code*.
  One table component, a `track` preset, and an averages strip.
- **Overview "Recent results"** duplicates a list you can get in Results. Keep it, but cap it at
  three rows and call it a digest. It is not a second page.
- **Integ Week** will be replaced by the Integ planner in 3.8.3. Do not improve it now.
- **`views.js` placeholder dashboard export** is dead code from the sprint days. Remove it.

## 5. Synergies — already working, use them more

- The `track` field (`cpale` / `integ`) already unifies results and study sessions. Every new
  view should be a **scope filter** on the same data, not a new store.
- Grade "Fill from" already links Results to the grade. Keep that direction only: results flow
  into the grade, never back.
- `freeHours` and `classHoursOn` are already shared by the Planner and Integ Week. One engine,
  two callers.
- The shared 1–10 rating means Screening is the fast input and Analytics the output. Do not add
  a third rating in the third window.
- `classEntries` already puts classes on the Calendar. Reuse it for the Integ month view.

## 6. Redundancies — the confusing ones

- Three weekly/calendar surfaces (Calendar, Integ Week, Class schedule) plus the planned master
  calendar makes four. This is the main source of confusion.
- Two planners (CPALE, Integ) plus the weekly view makes three places to look for "what now".
- Two to-do surfaces: Tasks page and the Week tab's task form.

---

## 7. Move / Merge / Go

> Read this list together with section 12. Section 12 records the decisions that override items below (Planner + Calendar stay separate, Study goals stay in Settings, the dedicated INTEG Results tab stays).

### Move
- **Calendar → SHARED.** It already shows classes and tasks for both sides, so it is not a CPALE page.
- **Settings › Study goals → Planner.** Weekly minutes are a planning input; they belong where the plan is built.
- **Settings › Assessment types → the assessment form.** Manage types where you use them; the hidden page stays as the editor.
- **Screening → rename to "Rate".** "Screening" is jargon; the page is a rating sheet.

### Merge
- **Planner + Calendar → one page with two tabs (Plan | Timeline).** Same data, one place to edit and see.
- **One results table** with a scope switch (CPALE · Integ · All) plus an averages strip for Integ. Kills the second code path and the "where do I log this" question.
- **One hour engine**: Settings goals, Planner availability, class hours and the Integ allocation become fields of one config, shown on one panel.
- **One work-type list**: assessment types and grade components point at the same list, so "Quizzes" means one thing everywhere.

### Go
- **Integ Week tab**, after the Integ planner exists (3.8.3).
- **The second results table** (keep the Integ averages strip).
- **`views.js` placeholder dashboard export.**
- The "add an Integ task" form inside Week (the to-do list in 3.8.1 owns it).

### Keep as is
- Study page (focus timer, log, heatmap). It is the only place that records real time.
- Syllabus (the source of truth), Screening (fast input), Analytics (the read-out).
- Data Management and Settings storage tools. They are boring and they work.
- Tasks page. It is the shared to-do and stays.

---

## 8. The third window must not add confusion

Three calendars and three planners is too many. The fix is not fewer pages, it is **one component
with a scope**:

- Build **one month grid** and **one planner engine**.
- Each page is a saved scope: `CPALE`, `Integ`, `All`.
- CPALE Calendar = scope CPALE. Integ Calendar = scope Integ. Master Calendar = scope All.
- Same for the planner: scope decides which subjects and which hours it may use.

Then "a separate calendar for Integ" costs a filter, not a second implementation, and the master
calendar is free. This also protects the shared hour budget: one engine plans, so one engine can
refuse to plan the same hour twice.

## 9. Recommended order

1. **3.8.0 fixes** (this audit's Move/Merge/Go list). No new features. One release, mostly moves and renames.
2. **3.8.1 Integ to-do list** (reads `tasks`, kind `integ`).
3. **3.8.2 Integ month calendar**, Notion style: count in the cell, click for the day, assessment
   events with a "scheduled / scored" state, Unscheduled strip.
4. **3.8.3 Integ planner**, Integ allocation first, CPALE floor second, Auto or Manual hours.
5. **3.6 master calendar** (scope All) + journal + mood. Only new things here, nothing rebuilt.

## 10. Open questions for the user

1. Rename "Screening" to "Rate"? It is clearer, but it is a rename you will see everywhere.
2. Merge Planner and Calendar into one page with two tabs? This is the biggest change in 3.8.0.
3. Move Calendar to SHARED, so CPALE has no calendar of its own?
4. Keep the Integ Results tab as a page, or make it a preset inside one shared Results page?

---

## 11. Changes shipped in 0.25.0 (2026-12-09)

- Navigation order is now Workspace, INTEG, CPALE, Personal, Results, Settings.
- Study, Tasks and Calendar sit in Workspace. Calendar moved out of CPALE.
- The group formerly called Shared is now Workspace.
- INTEG is capitalised in the nav, headings, tags and labels, matching CPALE.
- Screening was renamed to Rate.
- Syllabus no longer shows the 1-10 rating dropdown, the average badge or the branch-copy control.
- Study blocks are the real-life phases: 2nd Sem & Early Access, Early Access + F2F Overlap, F2F Review. Blocks can be added or removed in Settings.
- The CPALE exam date is editable in Settings.
- Daily hour budgets: a CPALE floor (default 1.5 h/day), an INTEG budget (default 2 h/day), a per-week INTEG override with a clear button, and an over-budget warning with a trim action.
- ▶ Focus links on tasks and calendar entries open Study with track, subject, topic and note pre-filled.

---

## 12. Contradiction resolutions (2026-12-09)

- Planner + Calendar merge: rejected. The Freebuild Brief keeps them separate. The audit's merge suggestion is withdrawn.
- Study goals location: left in Settings. Not moved into Planner.
- Results table: the dedicated INTEG results tab stays. No single shared table.
- Google Calendar: the master calendar should mirror to Google Calendar for phone checking. Added to Phase 3.6.

---

## 13. Changes shipped in 0.25.1 (2026-12-10)

- Syllabus file rows: the link field shrinks and the Open button keeps its own space. The button no longer covers the link text.
- Syllabus group count now reads "0/5 items · TOS 13", so the item count and the TOS weight are separate.
- Removed the stray "null" text under the Syllabus filter row.

---

## 14. Changes shipped in 0.26.0 (2026-12-10)

- The last visible "Screening" labels now say "Rate".
- INTEG is capitalised in the brand, track filters, planner note, Tasks page, grade page and task form.
- On narrow screens the study block header wraps, and its buttons move to their own line.

---

## 15. Changes shipped in 0.27.0 (2026-12-10)

- INTEG page has a **To-do** tab. It reads the shared `tasks` store with `kind: 'integ'`.
- You can add, tick and remove a task there.
- Tasks group by due date: Overdue, Today, This week, Later. Done tasks fold under "Done".
- The old add-task form in the Week tab is gone. The To-do tab owns it now. The shared Tasks page still shows all tasks.

---

## 16. Changes shipped in 0.28.0 (2026-12-10)

- INTEG page has a **Calendar** tab with a month grid (Monday start, 42 cells).
- Each cell shows a count and small dots for tasks, assessments, classes and term dates. Click a day to see its list.
- The default filter is INTEG. CPALE and All switches are there.
- Tasks tick from the calendar, and the To-do tab sees the same change.
- Assessments show as events. A scheduled assessment can take a score from the day list.
- Assessments now have a **scheduled** state: date, subject and type, with no score. It shows on the calendar and in Results, but it does not count as zero or feed the grade.
- Undated INTEG tasks sit in an **Unscheduled** strip.
- The month header has previous, next and Today buttons.

---

## 17. Changes shipped in 0.29.0 (2026-12-10)

- INTEG page has a **Planner** tab.
- It fills the free hours after classes. INTEG takes its daily budget, the CPALE floor stays free, and the rest goes to CPALE.
- One subject a day keeps the focus. You can set the order or rank by the weakest INTEG result.
- A 7-day or 2-week view. Minutes are whole 5-minute steps.
- The suggested plan shows free hours, saved CPALE hours and the INTEG room before you save it.
- Saved INTEG plan items can be ticked, started in Study, or removed.
- Saved CPALE plan minutes are subtracted, so the two plans do not claim the same hour twice.
- Manual per-day hours for each side are still open.

---

## 18. Changes shipped in 0.30.0 (2026-12-10)

- Calendar **All** filter is now the master view. It shows CPALE plan items, INTEG tasks, classes, assessments, the exam and term dates.
- New **Assessments** filter on the Calendar.
- **Google Calendar (.ics)** button on the Calendar. It downloads a calendar file with tasks, assessments, classes, exam, term dates and both plans. Import it into Google Calendar to see it on your phone. It is a one-way copy; export again after big changes.
- Personal page is now a **Journal** with a mood check (1–5) and a 14-day mood strip. Entries stay on the device.
- Custom personal events are still open.

---

## 19. Notes numbering decision (2026-12-10)

- The FAR tree from the user's workbook is final. It follows the lecture notes and the subtopic level used in INTEG and the review centers.
- It will not match the BOA TOS arrangement. Do not renumber or merge it.
- The official BOA TOS stays as a stored weight reference, not a second editable syllabus.
- A mapping table links each user group to one or more official topics, with a manual weight share when a group mixes topics.
- The Planner uses the mapped weight. Unmapped groups fall back to the parent weight, then to 1, with a warning.
- Other subjects keep the BOA tree until the user finishes their own numbering for that subject.

---

## 20. Pre-launch UI notes (user, 2026-12-10)

These are written down before launch. They are not built yet.

### 20.1 The seven notes

1. **Mood uses emoji.** Replace the 1–5 words and numbers with emoji faces. Keep the same 1–5 values in storage, so old entries still work.
2. **Journal history is too long.** Show the date and mood only. Make the body collapsible per entry. Open one entry at a time, or open all.
3. **Calendar overhaul.** The user does not like the current Calendar. They want a master calendar, and they want to add events and tasks from it.
4. **Planner is not editable.** The INTEG planner and the CPALE planner do not let the user edit or set the plan by hand. The user does not like this. Manual per-day hours are still open.
5. **Tasks and To-do are redundant.** The shared Tasks page and the INTEG To-do tab do the same job.
6. **Swap the calendars (option).** Move the INTEG calendar to the main Calendar. Move the current Calendar to the INTEG planner. This is not final. It reverses the 0.25.0 decision to keep Planner and Calendar separate, so confirm it before the build.
7. **Merge the calendar views.** A task on the main calendar should open Focus. The calendar should switch between a **month** view and the **2-week focus** view.

### 20.2 Other redundancy found

| # | Redundancy | Where | Fix |
|---|---|---|---|
| 1 | The **Week** tab repeats the planner, the task list and the calendar. It has no save. | INTEG › Week | Remove it after the planner can do manual hours. |
| 2 | Three task surfaces: Tasks page, INTEG To-do, and task rows on the Calendar. Only the first two can add or tick. | Workspace, INTEG, Calendar | One task list with one add form. Calendar shows the same list and can tick and add. |
| 3 | Two calendar looks: the Calendar uses day cards over a study block. INTEG uses a month grid. | Calendar, INTEG › Calendar | One month grid with a scope filter and a **Month / 2-week** switch. |
| 4 | Two planners plus the Week free-hour strip. Each computes free time in its own way. | CPALE Planner, INTEG Planner, INTEG Week | One planner engine with a scope (CPALE / INTEG). Manual hours are an override on the same engine. |
| 5 | Two "needs attention" lists: Calendar recovery and the Tasks overdue count. | Calendar, Tasks | One source. The Calendar list links to the task list. |
| 6 | Two ways to set weekly hours: Settings study goals and planner availability. | Settings, Planner | One owner. The other only reads. |
| 7 | Two rating inputs write the same field: the Rate page and the Syllabus row. | Rate, Syllabus | One editor. The other is read-only. |
| 8 | Assessment types in Settings and grade components in INTEG name the same work. | Settings, INTEG › Grade | One shared type list. |
| 9 | The Calendar has a **Personal** filter, but the app creates no personal events. The filter is always empty. | Calendar | Add custom personal events, or hide the filter until they exist. |

### 20.3 Other issues found

- The Calendar cannot tick a task and cannot add a task or an event. It only links to Focus. The INTEG calendar can tick. The master calendar should do both.
- The Calendar shows the active study block range, not a month. The INTEG calendar shows a month. The user sees two different time scales for the same data.
- The `.ics` export has no personal events, because none exist. If events are added, the export must include them.
- The INTEG To-do add form has no minutes field. The Tasks page does. One form removes this difference.
- The Mood strip shows the day number and the digit 1–5. Emoji will make it faster to read, and the digit can stay as the accessible label.
- Journal entries are sorted by date, but a new entry can be added for a past date and then sits in the middle. That is correct, but the collapsed list must show the full date, not only the day number.

### 20.4 Proposed order (needs user approval)

1. **One calendar component.** Month grid and 2-week focus, scope filters, add task, add event, tick, Focus. Use the INTEG month grid as the base.
2. **One task surface.** Keep the shared list. Remove the duplicate add forms. The To-do tab becomes a saved filter of the same list.
3. **One planner with manual hours.** Scope switch, editable per-day minutes, Auto or Manual. Remove the Week tab.
4. **Personal pass.** Emoji mood, collapsible journal history, custom personal events on the calendar.
5. **Then** the FAR notes tree and the TOS weights.

Open decision: item 6. Does the current Calendar (study blocks and day cards) move under INTEG › Planner, or does it stay as a second view of the one calendar component?

---

## 21. Changes shipped in 0.31.0 (2026-12-10)

The user resolved the open decision: **one calendar only**. The old day-card timeline is now the 2-week view of that one calendar, not a second page.

- **One Calendar.** It has a Month grid and a 2-week focus view. The Month grid is the default; click a day to see its list.
- **Add from the Calendar.** A task form (title, track, subject, due date, minutes) and a personal event form (title, date, time, notes) sit on the Calendar. A task can be ticked and started in Focus from the same list.
- **Personal events are real now.** They save under the `personalEvents` setting, show under the Personal filter, and are included in the `.ics` file.
- **INTEG Calendar and INTEG To-do tabs are gone.** INTEG now has three tabs: Grade calculator, Results and Class schedule.
- **INTEG Planner and Week tabs are gone.** The Workspace Planner has a **CPALE plan** and an **INTEG plan** scope. The INTEG scope keeps the existing logic: classes first, INTEG budget next, CPALE floor kept free. Class hours only reduce free time inside the term, so the hours return after May.
- **One task list.** The Tasks page stays in WORKSPACE and gains an All tracks / CPALE / INTEG / Personal filter. The Calendar writes to the same task store.
- **Personal page.** Mood is now emoji (the stored 1–5 values do not change). Journal history shows the date and mood, and the body opens on click. Personal events can be added there too.
- **Calendar cleanup.** The three block cards and the long block guide are removed from the Calendar. The active block name stays in the header, and the dates stay in Settings and the Planner.

Still open after 0.31.0:
- Manual per-day planner hours. The user wants to edit the plan by hand; the existing Auto logic is unchanged for now.
- Calendar recovery and the Tasks overdue list still show the same overdue tasks in two places.
- Settings study goals and planner availability still both set weekly hours.
- Rate and the Syllabus row still both write the self-rating.
- Assessment types and INTEG grade components still use separate name lists.

Fixed in 0.31.0 (from section 20): the empty Personal filter, the missing add buttons, the duplicate task surfaces, the duplicate calendars, the duplicate planners, the two time scales, and the `.ics` gap for personal events.

---

## 22. Architecture decisions after the user review (2026-12-10)

### 22.1 One allocation rule (built in 0.32.0)

`allocateDay()` in `planner.js` is now the only place that calculates a day's hours. It returns:

- availability, class minutes and free minutes;
- the INTEG request, the CPALE floor and the saved CPALE and INTEG minutes;
- the INTEG room and the INTEG target (the smaller of the request and the room);
- the CPALE target (free time after the INTEG target);
- `overBudget` and `shortfallMin`.

The rule is: **free = availability − classes; CPALE floor is protected first; INTEG is trimmed to the room above the floor; a saved CPALE plan also reserves its own hours.** Both planners and the over-budget warning read this result. The warning can no longer disagree with the allocation.

The weekly INTEG override is now labelled as a **daily** value applied to every day in that week. The behaviour is unchanged and the label is honest.

### 22.2 Manual edit (built in 0.32.0)

- A suggested CPALE row can change its minutes or be removed before saving.
- A suggested INTEG day can change its minutes, change its subject, or be removed before saving.
- A saved CPALE or INTEG item can change its minutes.
- Manual availability per day is still open. Today the available hours are a weekly pattern with a per-week INTEG override.

### 22.3 Recommendation ownership (decision, not refactored)

| Component | Owns |
|---|---|
| `reco.js` | Priority and the recommended action. |
| Overview | The top 3 actions only. |
| Planner | Turns priority into dated work. |
| Analytics | Explains why a topic is weak. It does not choose the next action. |

### 22.4 Assessment infrastructure (decision, not refactored)

- One `assessments` store, one `assessmentRows` store, one score calculation, one validation path.
- The `track` field separates CPALE and INTEG. Do not add a second assessment database.
- INTEG Results stays a dedicated page, but it is a **presentation** of shared assessment data.
- Schema 8 adds the `assessmentId` index on `assessmentRows`. Save and purge now read only the rows for one assessment.

### 22.5 Interface rule

Every page applies filters and presentation only. Shared engines do the calculation. The shared engines are: calendar events, time allocation, recommendations, assessment calculations and analytics. Shared utilities are: date validation, track filtering, backup/restore, data validation and storage access.

### 22.6 Keep these separations

- CPALE Planner and INTEG Planner stay separate **interfaces**; their scheduling calculation is shared.
- Keep the dedicated INTEG Results page.
- Do not merge Planner and Calendar.

Remaining work: refactor the recommendation readers and the assessment presentation so they only read shared results; add manual availability per day; then continue with FAR/TOS.

## 23. INTEG topic tracker (0.33.0)

- One tree in `nodes`. A row without `track` is CPALE. An INTEG row stores `track: 'integ'` and an id that starts with `i:`. The subject root is created on the first chapter, so nothing is seeded.
- `nodeTrack()` and `nodesFor()` live in `model.js`. `screenGroups()` defaults to CPALE, so a caller must ask for INTEG on purpose.
- CPALE pages filter by track: Syllabus, Rate, Analytics, Planner, Study, and the assessment row picker (which follows the draft's track). `numberCodes()` skips INTEG rows.
- Stage ticks live in `progress` as `stages: { notes, theory, drills }`. `done` is kept in sync so the shared store stays valid. `discussedOn` holds the class date and `self` holds the 1–10 confidence.
- `integ-topics.js` owns the weights (Notes 20, Theory 30, Drills 50), the per-topic score, the subject summary and the 14-day / Low-confidence review flag. It is pure and tested in `tests/integ-topics.test.mjs`.
- No new store and no schema bump. Backup, restore and reset work unchanged.
- Phase 2 of the tracker (quiz log, Master Subject Dashboard, Exam & Drill Log) is recorded in `STAGE3_BACKLOG.md` as 3.10.
