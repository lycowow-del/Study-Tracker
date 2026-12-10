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
