# Tickmark — Stage 4 Backlog

**Stage 4 purpose: design, review, and launch one phase at a time.** This is the active planning backlog. Stage 3 is retained as a historical record in [STAGE3_BACKLOG.md](STAGE3_BACKLOG.md) and [STAGE3_AUDIT.md](STAGE3_AUDIT.md).

## Stage 4 working rules

- **Design then launch one phase at a time.** Finish a phase's design and acceptance criteria, review them with the user, and wait for explicit approval to launch/build that phase. Later phases may remain undesigned while an approved phase launches; this is not blanket approval for the rest of Stage 4. Do not implement during a phase's design step.
- Carry forward unfinished Stage 3 work, but first compare it with the current 0.38 build. Some unchecked Stage 3 boxes were later shipped or made obsolete; do not repeat completed work.
- Preserve the current architecture and user data unless an approved design requires a reviewed migration. No destructive migration.
- Keep user-owned notes/docs out of the app source, release ZIP, and GitHub repository.
- For a future release, sync the app version and service-worker version, update cached assets, preserve backups/migrations, and document the acceptance checks.
- The user uploads manually to GitHub; do not push or deploy.

## 4.0 — Inventory, carry-over triage, and design map *(source audit done; order/acceptance proposal awaits user review)*

- [x] Audit the current 0.38 build against every carried-over item below; label each `still needed`, `already done`, `superseded`, or `deferred by user` with evidence. See **4.0 audit findings** below.
- [x] Review the current CPALE/INTEG/Workspace/Personal/Results/Settings flows and the existing Stage 3 audit; update the one-line purpose, overlaps, duplicates, and ownership map for Stage 4.
- [x] Produce a dependency map for all requested feature groups: topic catalog and TOS mapping; analytics/mastery; planner allocation; INTEG recall; document reader/Gemini; Testbank; sync/OneDrive.
- [x] Record a decision log with `decided`, `proposed`, and `open` labels. Nothing marked `proposed` or `open` becomes a build requirement until the user confirms it.
- [~] Draft the feature order and acceptance criteria as per-phase design/launch gates. The proposal is recorded below; user review/agreement is still required before any phase launches.

### 4.0 audit findings (source review of `work/full-build`, version 0.38.0)

This was a source-code/backlog review only. No tests were run and no feature code was changed. The supplied `work/full-build` snapshot does not contain the `tests/` directory referenced by its README, so test coverage cannot be confirmed from this snapshot.

| Carried-over area | 4.0 status | Evidence / outcome |
|---|---|---|
| Stage 3.1 analytics date handling | **Implemented; regression evidence still needed.** | `js/sprint2.js` has strict real-date validation; `js/model.js` uses local calendar dates; `js/analytics.js` validates result dates and computes day numbers as UTC date-only values; `js/analytics-view.js` uses `localISO()` for 7/30-day study windows. Existing Stage 3 regression-test task remains open because test files are absent here and tests were not run. |
| Stage 3.2 analytics leaf drill-down | **Already done.** | Supplied app is labeled 0.38.0; `js/analytics-view.js` includes leaf rows, leaf status and weak-leaf start guidance. |
| INTEG tracker and current Review flag | **Already done; retain the distinction.** | `js/integ-topics.js` and `js/integ-view.js` provide editable Notes/Theory/Drills phases, confidence, discussed date, weighted score, and the low-confidence/14-day Review reminder. This Review flag is not a dated Recall schedule. |
| One Workspace Planner and one master Calendar | **Already done at the page level.** | `js/main.js` routes one Workspace Study/Tasks/Calendar, one CPALE Planner, and no Planner or Calendar tab under INTEG. `js/planner-view.js` contains CPALE and INTEG scopes; `js/calendar.js` is the combined calendar. Old standalone INTEG screens must not be rebuilt. |
| Shared planner allocation | **Partly done; two known gaps remain.** | `js/planner.js` has shared availability/classes, Auto/Manual, CPALE daily/weekly minimums, and shared daily allocation. Sunday still defaults to 2 hours (`DEFAULT_PLAN.hours[0]`) and can be edited, so the user's no-Sunday rule is not enforced. `allocateDay()` reports `integPlannedMin` but its `totalRequestMin`/over-budget result omits saved INTEG minutes; keep this bug in the build backlog. |
| CPALE syllabus/TOS versus user's notes catalog | **Implemented in 0.39.0.** | `data/topic-catalog.json` supplies the approved flat 198-topic catalog and crosswalk metadata. `js/main.js` labels it Topics; the old CPALE tree is soft-hidden; selectors, ratings, Dashboard/Planner and Analytics consume the catalog topic nodes. Official weights are read-only tags and do not alter mastery. |
| INTEG Recall scheduler | **Not implemented; still needed.** | No Recall event/history/scheduler exists in the current data model. `buildIntegPlan()` currently selects tracker topics by Review flag then mastery; it has no due dates, fixed Day 1/Day 3 sequence, or recall ratings. |
| In-app PDF/DOCX reader and Gemini comparison | **Not implemented; still needed.** | `js/links.js` and `js/office-links.js` classify paths and open desktop Office/Edge. The PWA does not read local files, render PDF/DOCX, extract note text, or call Gemini. |
| Gemini Testbank | **Not implemented; still needs design/service decision.** | No Gemini/Testbank/API integration appears in the supplied app source. Keep Testbank distinct from Recall comparison. |
| Shared server/device sync | **Not implemented; intentionally last, still open.** | The app is local-first/IndexedDB; no server sync/auth layer appears in this snapshot. Design after feature data models stabilize. |
| OneDrive/Graph Stage 2 request | **Deferred for user confirmation.** | Not implemented. The newer request is to open/read linked local PDF/DOCX in the PWA; that may replace or narrow the old cloud file-management scope, but this is not yet confirmed. |
| GitHub wrong-repository/deploy reminder | **Cannot verify from local source; external/user confirmation needed.** | No repository/deployment context is available in this build snapshot. Do not push or deploy. |
| Prepared INTEG launch-feedback ZIP | **Cannot verify whether uploaded/applied.** | Current `js/integ-view.js` has a CPALE syllabus group dropdown with custom/paste alternatives; the live deployment/ZIP upload state is not observable from the source copy. Ask only if a remaining live issue is reported. |

**Additional evidence for the catalog change:** `js/model.js` currently uses generated IDs (`t:`, `g:`, `n:`) while keeping display `code`/`ref` separately; `js/views.js` also has a chart-block renumber action. The new catalog should use stable Tickmark-prefixed IDs and temporary IDs for topics added in-app. Existing records are test data and do not need to be migrated.

### First-phase design input received

- The user supplied `Notes Reference.xlsx`; a separate copy with subject-prefixed references is available as `outputs/Notes Reference - Subject-prefixed.xlsx`. The original workbook was left unchanged.
- IDs in the copy use Tickmark's subject codes (`FAR`, `AFAR`, `MAS`, `AUD`, `RFBT`, `TAX`). The source sheets remain `FAR`, `AFAR`, `MS`, `AUDITING`, `RFBT`, `TAXATION`; the import keeps that source-sheet field separately. The copy has 206 prefixed numeric references, including `AUD-1` (originally stored as text), with no duplicate IDs. Lettered section markers remain unprefixed.
- Subject worksheets expose `Ref` and `Topic / Subtopic / Competency` columns; they do not provide note links or a trusted weight-mapping table. The Overview contains `#REF!` summary formulas, so do not use it to source official weights. Use the official BOA PDF separately for the internal TOS reference.
- The user confirmed this is the visible Topics catalog; the separate official BOA PDF remains the internal TOS/weight source. The user chose a flat list in workbook order and decided to omit lettered section rows from the app. The reviewed catalog has now been seeded by the 0.39.0 app; legacy CPALE nodes are soft-hidden and no test records are migrated to the new IDs.
- Workbook inspection found that lettered section markers vary across subjects. The import will ignore them and retain the order of numeric topic rows only.

### Phase 4.1A — Catalog and ID design (launched and implemented in 0.39.0)

**Purpose:** make the user's workbook the single visible CPALE **Topics** list and establish stable topic identity without replacing the internal official TOS reference.

**Draft record model:**

- `catalogId`: Tickmark subject code plus the workbook's original numeric reference, treated as text (examples: `FAR-1000`, `MAS-100`, `AUD-1`, `RFBT-100`). This preserves the numbering and is unique across subjects.
- `sourceSubject`: the exact workbook sheet/code (`FAR`, `AFAR`, `MS`, `AUDITING`, `RFBT`, `TAXATION`). `appSubject` uses Tickmark's codes (`FAR`, `AFAR`, `MAS`, `AUD`, `RFBT`, `TAX`).
- `sourceRef`: the original raw reference string from the workbook. Keep the source value separately so the composite ID can be checked and reconstructed.
- `displayRef`: show the full Tickmark-prefixed ID throughout the app.
- `title` and `order`: preserve exact text and workbook order in a flat list. Numeric reference rows become topic records; lettered section rows are omitted.
- `noteLink` and progress/rating metadata are app-owned fields keyed to `catalogId`; they are not source columns in this workbook.
- `tosMappings`: separate links from a user catalog ID to official TOS sections, with mapping status, official section weight/item count, and source page. For Phase 4.1 tags, the shown percent is the full official TOS section weight, not a share assigned to one note topic; never add repeated tags together. Planner allocation shares, if needed, belong to the later CPALE planner design.

**Draft import and migration behavior:**

1. Parse each sheet by its source sheet code. Preserve all numeric reference rows in their original order as a flat list. Omit lettered section markers; do not infer parent/child relationships.
2. Show an import preview with the flat order, IDs, missing/duplicate values, and subject-code aliases.
3. Existing application records are test data and are not migrated. Import preview and validation still block duplicate or malformed catalog IDs.
4. Generate stable IDs for workbook topics. New in-app topics begin with temporary IDs; when committed to the catalog, Tickmark assigns the next available number in that subject.
5. Make the imported catalog the source for the Notes/Topics page, topic selectors, Rate, and Analytics labels. Keep official TOS data separate and use only reviewed mappings for read-only weight tags.

**Phase acceptance and implementation:**

- The page is named **Topics**. All six workbook sheets and 198 active topic rows are represented with Tickmark-prefixed IDs, exact source refs/titles, source and app subject codes, and workbook order. The eight numeric headings marked IGNORE stay out of the active list; all 206 source rows remain auditable in the revised crosswalk workbook. Lettered section rows are omitted.
- [x] The catalog contains 198 active topics with unique, subject-prefixed IDs. Startup validation blocks a catalog with a wrong count, duplicate IDs, missing titles, unsupported subjects, or invalid ID prefixes.
- [~] The corrected workbook and revised crosswalk were reviewed before launch. The initial catalog is bundled as compact topic metadata; there is no in-app workbook import/preview screen in this release.
- All topic-facing screens use the same catalog records; test data is not carried forward.
- [x] The official TOS is not displayed as a competing topic tree. Read-only tags show mapped official section weights separately and the reviewed MERGE/AVERAGE note weight. The weights are not blended into mastery scores.

**0.39.0 implementation record:** `data/topic-catalog.json` contains the 198 reviewed topic records and their crosswalk metadata. `js/db.js` seeds them once, soft-hides the prior CPALE tree, and leaves INTEG records untouched. The user catalog drives Topics, study/assessment selectors, Rate, Dashboard/Planner labels, and Analytics. Temporary in-app topics can receive the next available subject-prefixed number when committed; unmapped additions show no invented weight. Existing CPALE records are not migrated. App and service-worker versions are both 0.39.0, with the new catalog cached offline. JavaScript syntax checks passed; the app test suite was not run.

**0.39.1 feedback update:** Topic cards now let the user edit the topic name and full subject-prefixed ID, or remove an entry. ID changes carry through progress, assessment rows, screening rows, study sessions, plans, timer state, and any task/coursework references; duplicate and malformed IDs are rejected. Remove is recoverable through Settings > Recently removed. Removed redundant helper/status copy from the Topics page; no workbook topic rows were guessed or removed. App and service-worker versions are both 0.39.1.

**Crosswalk decisions applied:** [Tickmark Stage 4.1 TOS Crosswalk - Revised.xlsx](../../outputs/Tickmark%20Stage%204.1%20TOS%20Crosswalk%20-%20Revised.xlsx). The user's edited CSV response was applied to all 206 rows. Eight heading rows marked IGNORE are excluded from the active flat Topics list, leaving 198 active topics. Forty-three exact same-subject matches were auto-accepted; other mappings were confirmed or selected by the user. MERGE uses the sum of the mapped official section weights for topics combined in one lecture note; AVERAGE uses the arithmetic mean where one note maps to multiple TOS sections. The TOS section weights remain separately visible. The user's responses mapped the three former unresolved rows (FAR-840, FAR-850, RFBT-330); none remain unresolved. Restored official PDF page references that Excel had converted to dates.

**Phase status:** launched by the user's “all good” approval after review of the revised workbook. Planner allocation shares and treatment of unmapped/new topics remain for the CPALE planner phase. An in-app workbook import/preview screen remains outside this release; catalog source validation runs at app startup.

### 4.0 current page ownership map

| Area | Current purpose / owner | Stage 4 implication |
|---|---|---|
| Workspace — Study | Records actual study sessions and focus time. | Remains the source of logged time. |
| Workspace — Tasks | One combined CPALE/INTEG/personal task list. | Keep one task store and track filters. |
| Workspace — Calendar | One calendar for plans, classes, assessments, tasks, personal events, and filters. | Do not add a separate INTEG calendar. |
| INTEG | Dashboard, grade calculator, topic tracker, results view, and class schedule. | Recall action belongs on topics; schedule/queue belongs in Workspace Planner. |
| CPALE — Overview | Summary/readiness and recommended next steps. | Should read the same user topic catalog as Analytics/Planner. |
| CPALE — Syllabus (current label) | Current official-tree topic records, ticks, links, flags, and TOS labels. | Replace with the user's flat Topics catalog; official TOS remains internal. |
| CPALE — Planner | Builds/saves CPALE work and missed items using availability and existing weights. | Add reviewed crosswalk/85% policy only after workbook mapping and user approval. |
| Personal | Journal/check-in, mood/energy, and personal events. | Journal and calendar events have separate jobs; event creation may appear in both but uses one data store. |
| Results — Rate | Fast self-rating input for CPALE topics. | Ensure it uses the same user-owned topic IDs as Topics. |
| Results — Assessment History | Shared assessment entry/history, with track-specific data. | Keep one assessment store/calculation. |
| Results — Analytics | CPALE evidence/mastery detail plus INTEG tracker comparison and study time. | Current cross-track rollup matches topics loosely by name; Stage 4 must design explicit topic identity and explain combined vs per-track figures. |
| Settings / hidden tools / data management | Configuration, assessment types, errors, backup/export/restore. | Preserve user data; avoid adding duplicate sources of truth. |

**Overlap/duplicate outcome:** several old Stage 3 overlaps were already resolved in 0.31 (one planner, one Calendar, one task surface). Calendar “Needs attention” intentionally summarizes both overdue tasks and missed study-plan items, but overdue tasks also appear in Tasks; decide whether the Calendar summary is useful or redundant. Keep Study logging separate from planned blocks. Assessment Types and grade components represent different things (assessment methods versus course grading weights), so do not merge them by default. Settings weekly study goals are targets; Planner hours are daily capacity. The old Rate/Syllabus self-rating duplication is already resolved: the current Syllabus rows expose coverage ticks, links, flags and comments, while Rate owns the 1–10 self-rating. Remaining concrete checks are saved-INTEG-minutes budget validation, hard Sunday availability, Workspace Calendar entry links from INTEG, and Analytics' same-subject combined view/name-based matching.

### Status register for every Stage 4 carry-over

The status applies to the child checklist items under the indicated heading. A feature can be **already done in the source** while its regression checks remain **still needed**. “Deferred” means there is no build authorization/scope yet, not that the idea is deleted.

| Stage 4 checklist area | Status of its child items | Evidence / reason |
|---|---|---|
| 4.1 user catalog, IDs, mapping, weight tags, Analytics and import | **Implemented; in-app workbook preview deferred.** | 0.39.0 seeds 198 unique user topics, preserves IDs/order, soft-hides the old CPALE tree, exposes separate TOS tags, and uses the catalog in topic-facing selectors/rating/Analytics. The approved crosswalk was reviewed as a workbook before launch. Runtime validation blocks invalid catalog data; this release has no workbook upload/preview UI. |
| 4.2 Recall action, queue, attempt/rating history and schedule | **Implemented in 0.40.0; document/Gemini comparison deferred to 4.3.** | `js/recall.js`, `js/integ-view.js`, `js/planner-view.js`, migration 9 in `js/db.js`, and the `recalls` backup store implement the local recall flow, scheduler and due queue. |
| 4.3 PDF/DOCX reader, file access/storage, Gemini data flow/security | **Still needed** | Current local links hand files to desktop apps; source has no in-PWA reader or Gemini integration. |
| 4.4 Workspace planner | **Mixed: already done and still needed** | One Planner, Auto/Manual, daily/weekly CPALE minimums, class subtraction and editable plans exist. Sunday enforcement, over-budget accounting for saved INTEG items, Recall ordering/urgent behavior, and final Analytics/INTEG allocation decisions remain open. |
| 4.5 Analytics dates and historical behavior | **Implementation present; regression verification still needed** | Relevant pure logic is in `js/sprint2.js`, `js/model.js` and `js/analytics.js`; no test folder is present in this copy and tests were not run. |
| 4.5 architecture separation | **Partly present; refactor decision open** | Recommendation functions are in `js/reco.js`; assessments share stores; Workspace owns Planner/Calendar. The old INTEG view still contains unexposed calendar/planner code, and degree of “thin views” is not a release blocker until reviewed. |
| 4.5 duplicate concepts | **Partly resolved; Calendar recovery summary remains to decide** | Rate/Syllabus input duplication is gone; goals and availability, and assessment method versus grade weights are distinct. Calendar recovery repeats overdue-task context as a summary; decide if that is acceptable. |
| 4.5 Testbank | **Still needed if user retains scope** | No Gemini/Testbank code in source; model/service/file types and key handling are undecided. |
| 4.5 shared sync | **Deferred; still needed only if retained** | No server/auth/sync in build; Stage 3 placed this last after app features stabilize. |
| 4.5 legacy OneDrive | **Deferred for user confirmation** | Not present. The newer local-doc reader may supersede part of it; old Graph scope requires an explicit decision. |
| 4.5 GitHub repository/deployment reminder | **Deferred pending user/repository context** | Cannot establish intended repo or deployment state from this local source snapshot. |
| 4.5 launch-feedback patch status | **Partly present in source; external upload status unknown** | The CPALE-group topic picker is in the tracker source; whether the separate patch was uploaded cannot be observed. |
| 4.5 historical items marked for closure | **Verified done, superseded, or closed as non-actionable** | Details and source references are recorded directly in the “Items to close” checklist below; no feature should be rebuilt from these old boxes. |
| 4.6 per-phase design/launch gate | **Still needed before each phase launch** | Each phase needs its own reviewed design, acceptance criteria, and explicit user approval; later phases may remain in design. |

### 4.0 dependency map

```text
Corrected workbook
  -> validate Tickmark-prefixed IDs and flat workbook order
  -> build user-topic / official-TOS crosswalk
  -> finalize visible catalog and import validation
  -> topic-based Analytics and official-weight tags
  -> confirm 85%/15% rule
  -> CPALE planner priority integration

Current INTEG tracker + Workspace time rules
  -> decide Recall scheduling / mastery relationship
  -> design PDF/DOCX file access, reader, source references
  -> secure Gemini comparison flow (explicit Compare only)
  -> Recall queue in the existing INTEG planner

Stable catalog, planner, Recall and document data models
  -> optional shared server/device sync (last)

Testbank: separate user-facing feature; may reuse the approved secure Gemini service,
but must not be treated as Recall or block the catalog/Recall design.

Legacy OneDrive: scope decision first; retain only if it solves a need not met by
the approved local-file/accessible-URL reader.
```

### 4.0 decision log

- **Decided:** `Notes Reference.xlsx` is the visible Topics catalog. Preserve its topic titles, subject segregation, numbering, and workbook order in a flat list. Show full Tickmark-prefixed IDs throughout the app.
- **Decided:** Numeric references use Tickmark subject prefixes and must be unique across subjects (for example, `FAR-1000`, `MAS-100`, `AUD-1`, `RFBT-100`). Preserve the original sheet code separately (`MS`, `AUDITING`, `TAXATION`) and map it to the app subject (`MAS`, `AUD`, `TAX`). Do not key records on a bare number/title.
- **Decided:** Keep official BOA TOS data internal; show the user's catalog throughout topic-facing UI. Official weight may appear as a small read-only tag where mapping is sound.
- **Decided:** Recall remains separate from the INTEG Notes/Theory/Drills ticks, existing Review reminder, quiz score, and Testbank.
- **Decided:** First Recall checkpoints are fixed at Day 1 and Day 3 after the initial attempt; no Sunday study; missed Recall stays due and does not count as a failure; the user may manually pick an urgent topic.
- **Decided:** Design and launch one phase at a time. Each phase needs its own reviewed design and explicit launch approval; later phases may remain undesigned.
- **Decided for Phase 4.1:** Generate temporary IDs for in-app additions; page selectors, ratings, Analytics labels, and catalog update are in scope. Existing app records are test data and do not need migration. In Analytics, use the simple unweighted average for subject mastery.
- **Decided for official-weight display:** Show weight tags on topics. Label each percentage as the official TOS section weight, not as that individual note's share; show separate weights for multiple mapped sections and never combine them. Auto-accept exact same-subject matches; review proposed partial/split/moved/uncertain matches. Topics with unresolved mappings say `Mapping needed`; do not invent a numeric weight.
- **Proposed:** Use 85% of CPALE planning time for official-TOS-weighted allocation, with a flexible 15% pool for weakness, recent errors, and manual urgency. The estimate motivating 85% describes perceived syllabus alignment; this time-allocation translation still needs user confirmation.
- **Proposed:** Plan and launch each phase in dependency order: catalog/ID migration and crosswalk; Analytics; CPALE planner; PDF/DOCX reader; INTEG Recall and Gemini; separately scoped Testbank; sync last. Each phase gets its own design review and launch approval.
- **Open:** Review of the official TOS crosswalk; 15% pool scope and cross-subject normalization; Recall intervals after Day 3; file-handle/storage/OCR/backup choices; Gemini model/secure endpoint/cost controls; OneDrive scope; Testbank scope; server-sync choice; deployment status.

### 4.0 proposed feature order and design acceptance criteria

This is a **proposal for user review**, not blanket build authorization. Design, review, and launch each phase separately in this dependency order:

1. **Topic IDs, catalog, crosswalk, and import.** Accept when every workbook topic retains its visible subject, number, title, and order in a flat list; composite IDs are unique; import issues are reviewable; test data is not carried forward; official-section tags are accurate and never represented as topic shares; unmatched topics stay visible and usable with no invented weight.
2. **Analytics model and display.** Accept when all topic-facing Analytics uses the same user catalog and stable IDs; mastery is based on recorded evidence and remains separate from TOS weight; CPALE and INTEG views are not silently conflated; any combined figure states its formula; legacy date/time behavior has regression coverage.
3. **CPALE planner weight policy.** Accept when the final user-approved 85% interpretation and flexible share are explicit; cross-subject weights are normalized from confirmed official item totals; a topic's need/mastery and official relevance affect priority transparently; manual urgent work and unmapped topics have defined behavior.
4. **Shared planner and budget fixes.** Accept when classes are removed from study capacity, CPALE daily/weekly minimum shortfalls are visible, Auto/Manual requests are honored or warned without silently overwriting them, Sunday produces no study block, saved CPALE and INTEG minutes are both counted, and work is not double-booked.
5. **PDF/DOCX reader.** Accept when selected/supported PDF and DOCX notes can be viewed inside the PWA; unsupported, scanned, inaccessible, or oversized documents have clear handling; source/page/heading can be tied to a topic; user files remain outside source/ZIP/GitHub; storage and backup choices are visible and controllable.
6. **INTEG Recall and Gemini compare.** Accept when the fixed Day 1/Day 3 sequence, approved adaptive intervals, Sunday rollover, missed-day handling, urgent override, and separate ratings/history work as designed; no Recall marks Notes complete or counts as a quiz; document text is sent only after explicit Compare and only for the selected relevant passage; secrets stay server-side.
7. **Testbank (if retained).** Accept when supported test files can be sorted/tagged, quizzes can be generated by topic/mix/subject, a standalone HTML quiz can be exported, and the provider/key flow is secure. It remains separate from Recall.
8. **Shared sync (last, if retained).** Accept when the user can authenticate privately, local offline work still functions, sync retries safely, same-record conflicts are explained/resolved, and backups/HTTPS/cost/pause behavior are specified.

For every approved feature, the final design must also name affected screens/data stores, migration/backup impact, accessibility/error states, and a user-visible completion check. Regression tests are a later verification step; none were run during this audit.

## 4.1 — User topic catalog and internal official CPALE TOS reference

### User decisions to preserve

- The user's topic list, numbering, segregation, and order are the visible source for note/topic names in the app. The official BOA syllabus/TOS remains an internal reference and is not presented as a second topic tree.
- The visible navigation label is **Topics**; it shows the user's flat catalog, never the official syllabus tree. Show full prefixed Tickmark IDs throughout. Keep the INTEG tracker phase called `Notes` meaning “I wrote/made notes”; do not change that checkbox to mean reading or recall.
- Keep the user's note numbering, including when a topic is arranged under a different official TOS section/subject. The received catalog is `Notes Reference.xlsx`; do not infer hierarchy from its lettered section markers.
- Stable IDs use Tickmark subject codes (`FAR`, `AFAR`, `MAS`, `AUD`, `RFBT`, `TAX`; examples `FAR-1000`, `MAS-100`, `AUD-1`, `RFBT-100`). Keep workbook source sheet codes separate (`MS`→`MAS`, `AUDITING`→`AUD`, `TAXATION`→`TAX`). Do not key records on a bare number or title.
- The user's topic list drives the Notes/Topics view, linked notes, topic selectors/dropdowns, ratings, and Analytics labels/grouping. The official TOS hierarchy and codes stay behind the scenes.
- Display official TOS relevance as a small read-only weight tag where mapping is clear. Indicate partial, split, unmapped, or moved mappings without exposing the hidden official tree.
- The user's estimate that the exam follows the official syllabus roughly 60–80% of the time motivated an 85% setting. This is an estimate of syllabus alignment, not a claim that a topic has an 85% chance of appearing.

### Design work and proposed model (not implementation approval)

- [x] The reviewed prefixed workbook is the visible flat Topics catalog. The bundled catalog preserves all 198 active IDs, subjects, titles and workbook order; app startup rejects duplicate IDs, missing titles, unsupported subjects, invalid prefixes, or a wrong row count.
- [x] Prepare and apply the reviewable crosswalk from each user topic to official PDF TOS sections, section weights, item counts, source pages, and user responses. Revised workbook is in `outputs/Tickmark Stage 4.1 TOS Crosswalk - Revised.xlsx`; eight IGNORE headings are excluded from the active list, and no mapping remains unresolved.
- [x] Phase 4.1 tags show official-section weights separately, plus the reviewed MERGE sum or AVERAGE result for a note where applicable. Planner allocation shares and treatment of unmapped/new topics remain in the later CPALE planner phase.
- [ ] Confirm the source/version of the official TOS table and validate its per-subject totals and item counts. Store it separately from the user's editable catalog; updates to one must not overwrite the other.
- [x] Official TOS weights appear as read-only tags on Topics and Analytics; separate mapped sections retain separate tags and section context. No second editable syllabus page.
- [x] Mastery remains a topic-level result from tracked evidence. Official weights remain separate and do not inflate or deflate the Analytics score.
- [ ] Proposed planner interpretation of 85%: allocate an 85% syllabus-guided share using official section weights (and subject exam item counts for cross-subject normalization); leave 15% as a flexible pool for weak mastery, recent quiz errors, and manually urgent topics. Review and approve this behavior before building. Do not simply multiply every official weight by 0.85, since that preserves the same ranking and leaves the remaining share undefined.
- [ ] Decide whether the 15% flexible pool is shared globally or within each subject, how it is allocated among unmatched topics, and how manual urgent overrides affect the rest of a day's plan.
- [x] Analytics displays the user's flat topic names and IDs with mastery and official-weight references side by side. CPALE subject mastery uses the decided simple unweighted average of scored topics; TOS weights do not double-count split mappings.
- [~] Existing app data is test data and is not migrated to new IDs. The reviewed workbook served as the pre-launch review; app startup validates bundled catalog data. No workbook upload/preview screen was added.
- [x] Official mappings are separate metadata and do not replace or renumber user entries when the syllabus places a topic elsewhere.

## 4.2 — INTEG active recall and review scheduling

**Scope carried forward:** INTEG topics first. Recall is separate from the existing Notes/Theory/Drills tracker and from the Gemini Testbank.

**Design status:** User approved the final interval/evidence proposal (“YES ALL GOOD”) and launched 4.2 with “GO AHEAD.” Core Recall and scheduling are implemented in 0.40.0. In-app file reading and Gemini comparison remain in 4.3 and are not part of this release.

- [x] Add a Recall action to each INTEG topic and a due-Recall queue in the Workspace INTEG planner. The queue is a suggestion; a user may start a recall for any topic, including an urgent quiz topic.
- [x] Recall starts with a free-response prompt. Notes are not revealed before submission. Draft text autosaves locally.
- [ ] After submission, let the user inspect the linked reference document in the PWA and explicitly request Gemini comparison. Feedback should identify supported points, key omissions, inaccurate claims, and source page/heading when available. **Deferred to 4.3; no reader or AI request is included in 0.40.0.**
- [x] Capture the user's separate rating: `Forgot`, `Partly remembered`, `Got it`. Keep attempt, rating, timestamp, response, and schedule metadata separate from Notes/Theory/Drills ticks.
- [x] Fixed early schedule confirmed: first recall on Day 0; next due one calendar day after that recall; next due three calendar days after the second recall. Each interval is counted from the date the prior recall was actually completed, not from the originally planned due date.
- [x] Calendar-day intervals confirmed; a due date on Sunday rolls to Monday. A missed recall remains overdue and moves to the top of the next study day's queue; missing a day is not a failed answer and does not advance the interval.
- [x] A manually selected urgent topic may take the current INTEG study block. Keep displaced recalls overdue; do not mark them done or add a second hour budget.
- [x] Early manual recalls count as a completed attempt and calculate the next due date from the actual completion date.
- [x] Recall writing, rating, comparison, and next-due data are stored locally, can be deleted by the user, and remain separate from Notes/Theory/Drills.
- [x] Recall stays separate from Analytics mastery initially; it does not count as a quiz score or silently change the existing mastery metric.
- [x] Post-Day-3 interval ladder approved: `1, 3, 7, 14, 30` calendar days. Base interval from the completed recall rating: `Forgot` -> 1 day, `Partly remembered` -> 3 days, `Got it` -> 7 days. After the fixed Day 1 and Day 3 checkpoints, combined topic evidence may move the base by at most one ladder step shorter or longer; clamp to 1–30 days. `Forgot` remains 1 day. If evidence is missing or inconclusive, keep the rating-based base interval.
- [x] Combine evidence without treating a subject-wide quiz as topic evidence: direct recall rating sets the base; INTEG tracker topic mastery and recent count-based quiz accuracy for rows explicitly linked to that topic are supporting signals. Quiz evidence uses the last 30 days and requires at least five questions. Weak is below 60%; strong is 80% or higher; otherwise neutral. Move one rung only when all available signals agree; mixed/neutral/missing leaves the rating base. A `Forgot` rating is always one day. An assessment breakdown with multiple topic rows supplies evidence per linked topic; untagged subject-level results do not.
- [x] A `Forgot` rating at a fixed Day 1 or Day 3 checkpoint does not insert an extra next-day retry; continue to the next fixed checkpoint. Adaptive rating-based scheduling begins after the fixed Day 3 checkpoint.
- [x] Automatically pull a scheduled recall earlier when a dated quiz/exam is explicitly linked to that topic and occurs before its due date. Schedule it on the last eligible study day before the assessment (never Sunday); if a recall is already due on or before that day, do not create a duplicate. The completed pull-forward recall counts as the attempt and the next interval is counted from its actual completion date. A subject-wide assessment without topic links does not reschedule every topic.
- [x] Preserve the existing Review flag (low confidence or 14+ days idle) as a reminder distinct from scheduled Recall.

**0.40.0 implementation record:** Added the `recalls` IndexedDB store in schema migration 9 and included it in backup/restore. `js/recall.js` contains the date-only interval and Sunday rules. Every INTEG Tracker topic has a Recall action, free-response editor, resumable local draft, rating buttons, recent attempt history, and per-topic history deletion. Attempt 1 schedules +1 day; attempt 2 +3 days; later intervals use the approved ladder, direct rating, INTEG tracker score, and recent topic-linked quiz accuracy (count-based quiz questions only, at least five questions from the last 30 days). Weak/strong thresholds are <60%/≥80%; a one-rung change occurs only when available evidence signals agree, while mixed, neutral, or missing evidence leaves the rating-based interval. Forgot always means 1 day. Assessments linked to a topic pull the due date to the last eligible day before the assessment, skipping Sunday; a missed pull-forward remains overdue after the assessment. Workspace Planner displays due/overdue recalls with direct links to the topic recall. Recall is separate from Analytics results, does not log study minutes, and includes no document viewer/Gemini call. App/service-worker version is 0.40.0; service worker caches `js/recall.js`.

### 4.2 launch acceptance criteria

- [x] Recall is available from every active INTEG topic, and the Workspace INTEG plan surfaces due and overdue recalls while still allowing manual topic starts.
- [x] The attempt is written before any reference or comparison; manual rating/scheduling works without Gemini. Linked document viewing and comparison remain 4.3 work.
- [x] First attempt schedules +1 day; second attempt +3 days, from each actual completion date. A Day 1/Day 3 `Forgot` does not add a retry or change the next fixed checkpoint.
- [x] After the two fixed intervals, apply the approved 1/3/7/14/30 ladder and rating mapping. Adjust at most one step only when available evidence agrees; `Forgot` remains 1 day. Subject-level untagged results are not used.
- [x] Sunday due dates move to Monday. Missed recalls remain overdue and sort first in the due queue. A linked assessment before a due date pulls the recall to the last eligible study day before it; calculate the next interval from actual completion.
- [x] Recall does not change Analytics mastery or quiz scores, and does not log extra study time. Existing Review reminders remain distinct.
- [x] Drafts, attempts, ratings, dates, evidence, and next-due state persist locally, are included in backups, and can be deleted per topic. Notes/Theory/Drills data is unchanged.
- [x] No note document is bundled or sent to Gemini. Document reading and explicit Gemini comparison are deferred to 4.3.

## 4.3 — In-app PDF/DOCX reading and Gemini comparison

**Status: design written for review. No feature code until the user approves.**

### What this phase adds

1. Open your note files inside Tickmark, with no Office or PDF app.
2. Link each document to a topic, with optional page or heading references.
3. After a Recall answer, press Compare and get feedback from Gemini. Only the passages you pick and your own answer are sent.

### 1. Document store

- New IndexedDB store `docs` (schema migration 10, add only). It is kept out of `DATA_STORES` on purpose: the JSON backup carries no note files. A full reset deletes it by hand.
- Record: `id`, `topicId`, `track` (`integ` or `cpale`), `subject`, `name`, `type` (`pdf` or `docx`), `size`, `addedAt`, `refs: [{page, label}]`, `copy` (true when the file bytes are kept), `bytes` (Blob, only when `copy` is true).
- The app never puts a note file in the ZIP, the repo or `data/`.

### 2. Add a document

- On an INTEG topic row and on a CPALE topic row, the link cell gains one button: **Add document**.
- One input: **Choose a file** from the device. `file://` and `C:\` paths still give today's "Open in app" / "Copy path" result, because a browser cannot read them.
- The app never fetches a document from a web address or OneDrive. A saved link on the topic row is used only to name the file the reader expects.
- Checkbox **Keep a copy in this app**. Default: off. Off means the reader asks for the file again next time (a normal browser limit). On means the bytes live in IndexedDB, and Settings shows the total size with a Delete button.
- On add, ask for one optional page or heading, for example `p. 12 — Receivables`. More references can be added later on the same document.

### 3. Reader

- PDF: PDF.js. DOCX: Mammoth (document → HTML). Both files are bundled in the ZIP and cached by the service worker, so the reader works offline.
- The reader opens as a page, `#/reader/<docId>`, with: page or section view, a page jump box, the linked topic name, and the reference list.
- Scanned or image-only PDF: no text is found, so the page shows "No text in this file. It looks scanned. Reading images is not supported yet." OCR is out of scope for this phase.
- Limits: file 25 MB. DOCX text over about 2 MB is refused with a clear message.

### 4. Compare with Gemini

- Compare is offered only after a Recall answer is submitted. It is never automatic.
- Flow: open the linked document at its page → tick the passages you want (one checkbox per paragraph or block) → press **Compare**.
- Before sending, the app shows exactly what leaves the device: your answer, the number of selected passages, and the word count. You can cancel.
- The result shows four short lists: points you supported, key points you missed, claims that are wrong or unclear, and the page each point came from. The result is saved on the recall record (`compare` field) and can be deleted with the topic's recall history.
- Offline or failed request: a clear message and a Retry button. Nothing is lost.

### 5. Gemini key and privacy

- The key never goes into app code, the ZIP, the repo or GitHub.
- Three choices, one must be picked for launch:
  - **A. Key on this device only.** You paste the key in Settings once. It is stored in this browser's IndexedDB, is not in any backup, and can be deleted there. No account or server needed. The key is readable by anyone who can open this browser profile.
  - **B. Small proxy you control.** A tiny hosted endpoint holds the key; the app only calls that address. The key never reaches the phone or the browser. Needs one hosted service and a deploy key.
  - **C. No AI in this phase.** Reader only. Compare comes later.
- Recommendation: **A** for this phase. It needs no new account, and the key stays off the repo. Move to B if the app is used on a shared device.
- Default model: `gemini-2.5-flash` (fast and cheap). The model name is a Settings field, so another model can be tried without a new release.
- Cost guard: one Compare per press, no retry loop, and a visible daily call counter.

### 6. Backup, migration and safety

- Migration 10 creates `docs`. Old backups restore with an empty `docs` store; no data is lost.
- A kept document copy is **not** in the JSON backup (it would bloat the file). Settings says this in one line, and the copy can always be added again from the original file.
- Deletion: removing a document removes its copy and its references. Removing a topic asks first when it has documents.
- Error log covers add, read and compare failures.

### 7. Screens touched

- INTEG topic rows and CPALE topic rows: the link cell.
- New reader page `#/reader/<docId>`.
- Settings: "Documents and AI compare" block with the key field, model field, call counter, copy size and Delete.
- Recall panel: the Compare button and the saved result.

### 8. Acceptance criteria

- [ ] A PDF and a DOCX I choose from my device open and read inside the app on this phone, offline.
- [ ] The document stays linked to its topic after a reload, with its page or heading reference.
- [ ] An unreadable web address, an over-size file, a scanned PDF and an offline Compare each show a clear message and change no data.
- [ ] Compare sends nothing until I press it, and it shows the passages and word count before sending.
- [ ] The key is not in the ZIP, the repo, the backup file or the exported data.
- [ ] A backup made before this phase still restores.

### Decisions (answered by the user)

- [x] **Key handling: A.** The user pastes the Gemini key once in Settings. It is stored in this browser's IndexedDB only, is never in a backup, the ZIP, the repo or GitHub, and can be deleted in Settings.
- [x] **Keep a copy: yes.** A saved document keeps its bytes in IndexedDB, so it opens offline without picking the file again. Settings shows total size and a Delete button.
- [x] **Scope: INTEG only for now.** Documents and Compare start on INTEG topics. CPALE topics get the same reader after the semester switch, when CPALE becomes the active track.
- [x] **Device files only.** No OneDrive or URL input. A Windows path still shows Copy path.

### Launch gate

- [x] User approved the design ("Approve, build it"), and the phase is built in 0.42.0.

### 0.42.0 implementation record

- [x] `docs` store (schema 10) keeps the file bytes on the device; `js/docs.js` adds, lists, refs and removes documents.
- [x] `js/doc-text.js` (pure): file checks, 90-word passage chunks, page and heading labels, word caps, prompt build and JSON parse. Covered by `tests/docs.test.mjs`.
- [x] `js/reader-view.js` is the reader page `#/reader?topic=<id>` or `#/reader?doc=<id>`: PDF with PDF.js (text passages and a page canvas view), DOCX with Mammoth, reference line, Remove, Replace.
- [x] PDF.js 4.8.69 and Mammoth 1.8.0 are bundled in `vendor/` and cached by the service worker, so the reader works offline.
- [x] INTEG Tracker rows have a **Notes** chip that opens the topic's reader; the Recall panel has **Open notes and compare** after submit.
- [x] Settings has **Documents and AI compare**: key field (device only), model field, calls today, storage used, document list with Open and Remove.
- [x] Compare sends only your answer and the ticked passages, after a confirm step that shows the word counts. The result is saved on the recall (or the document) and shown as three lists.
- [x] Answer length is cut at 900 words; passages at 5000 words and 40 passages.

**Checks run:** `node tests/docs.test.mjs` passes; `node tests/plan-rules.test.mjs` passes; every `js/*.js` file passes `node --check`; all 53 service-worker assets exist. In the browser: schema moved to 10 with no errors; Settings shows the panel and two test documents; a DOCX showed 3 passages with their headings; a PDF showed p. 1 and p. 2 plus a rendered page canvas; a tick showed "1 passage(s) ticked"; without a key, Compare warned and sent nothing; both documents survived a reload and the tracker Notes chip opened the reader.

**Not checked:** a real Gemini call. No key was used, so the network path, model name and the result lists are untested. Add the key in Settings and press Compare once to confirm.

### 0.42.1 / 0.42.2 follow-up (built)

- [x] **The reader uses the note you already named on a topic row.** `#/reader?topic=<id>` reads `progress.link` and shows which file it expects. The file is chosen once from this device and kept, so it is not uploaded again. **No web address and no OneDrive fetch:** that stays as agreed, device files only.
- [x] `linkFileName()` turns a saved path or address into its file name, so the page can say "Your topic row points to FAR-120.docx".
- [x] Fixed a real bug found here: PDF.js takes ownership of the buffer it is given, which detached the stored bytes. The reader now hands it a copy, so the saved document stays usable.
- [x] **Topics page is a compact table again.** One row per topic: tick, ID, topic, official weight tag and note weight, notes link, then Read / Notes / Edit / Remove. The written notes and flags open under the row. The card layout is gone.
- [x] **Read** opens the reader for that topic. The reader's back link returns to Topics for a CPALE topic and to the INTEG tracker for an INTEG topic.

**Checks run (0.42.1):** `tests/docs.test.mjs` and `tests/plan-rules.test.mjs` pass; every changed file passes `node --check`. In the browser: the Topics table shows 77 FAR rows with no card layout; a PDF saved as a topic link opened with p. 1 and p. 2; a DOCX saved as a topic link opened with 3 passages and their headings; a Windows path link showed the path message; **Keep a copy** stored 1064 bytes, and the copy reopened after a reload with no network; the error log stayed empty.

### Still open from this phase

- [ ] CPALE topics get the same reader after the semester switch, as agreed.
- [ ] Real Gemini call and error cases (bad key, 429, offline) need one manual test with a key.
- [ ] Scanned PDFs have no OCR: the page says the file has no text.

## 4.4 — One Workspace Planner, shared time pool, CPALE and INTEG priorities

- [ ] Audit the 0.37 planner implementation against current user rules before changing it. Keep one Workspace Planner with CPALE and INTEG views; do not recreate duplicate INTEG planner/calendar tabs.
- [ ] Verify the INTEG context links back to the single Workspace master Calendar where needed. Do not restore a separate INTEG calendar.
- [ ] Preserve one shared availability pool: subtract fixed INTEG class hours first. INTEG is planned before CPALE, and CPALE receives the remaining time subject to its minimums. Keep classes separate from study minutes.
- [ ] Preserve per-day Auto/Manual controls, manual per-day hours, CPALE daily and weekly minimums, transparent infeasible-minimum reporting, and clear over-budget warnings. Include edited saved plan minutes in budget validation; silent overbooking is not allowed.
- [ ] Sunday has zero study availability for this user. Confirm default/override behavior and how Sunday deadlines or recall due dates roll forward.
- [ ] INTEG priority uses the agreed order: manually chosen urgent quiz topic; overdue/due Recall; tracker weakness; quiz/result evidence; saved subject order as tie-breaker. A manual override uses existing INTEG time and does not complete displaced work.
- [ ] Recall blocks consume the existing INTEG allocation. No double counting in plans or study-time totals.
- [ ] Resolve the existing open question about how INTEG hours appear in Analytics: show as INTEG study time, with a combined total available separately; do not mislabel them as CPALE study.
- [ ] Define whether non-manual INTEG allocation is a fixed weekly amount, percentage of remaining free time, or deadline/need-based. Reconcile with the user's latest shared-time rules before implementation.
- [ ] Define how CPALE topic weights, the proposed 85/15 rule, mastery gap, and manual urgency combine into the CPALE schedule. Keep the calculation understandable and inspectable.
- [ ] Verify the planner's over-budget warning counts edited saved INTEG minutes as well as requests and CPALE minutes; this was a known Stage 3 edge case.

## 4.5 — Carry-over engineering and product work (triage before scheduling)

These items remain in the Stage 3 record. Stage 4 must verify current status and decide whether each is still wanted before any build.

### Analytics and architecture

- [ ] Add regression coverage for strict date handling and local-time study windows (Stage 3.1 D/E), including impossible dates, leap years, imported/restored records, and UTC+8 boundaries.
- [ ] Verify preserved Analytics behavior: weights, decay, half-life, thresholds, accuracy, unanswered handling, recent performance, velocity, consistency, retention, calibration, error share, aggregation, and dashboard. Convert confirmed requirements into future acceptance checks.
- [ ] Review the three recorded architecture goals: `reco.js` owns recommendation priority; assessment storage/calculation is shared with INTEG Results as a filtered presentation; views stay thin while shared engines own calculations. Decide whether and when to refactor.
- [ ] Re-audit duplicate concepts: Calendar recovery vs Tasks overdue; Settings goals vs planner availability; Rate vs topic-tracker rating; assessment types vs grade components. Keep only changes still needed after inspecting 0.38.

### Testbank, sync, and legacy OneDrive request

- [ ] Revisit the unfinished Gemini Testbank flow: upload a test file, sort/tag questions, generate quizzes by topic/mix/subject, and export a standalone HTML quiz. Confirm file types, model, secure key handling, service decision, and relationship to Active Recall; keep the two features separate.
- [ ] Revisit the Stage 3.9 shared-data/server plan last, after feature designs: select backend; choose private login/device access; keep IndexedDB offline; specify push/pull/retry, multi-device conflict rules, HTTPS, automatic backups, cost/free-tier limits, and pause policy. Google Calendar auto-sync remains a later separate feature.
- [ ] Stage 2 had an unfinished client-side OneDrive/Graph integration request. Verify whether it is still wanted and whether it is superseded by the new local-file reader. If retained, its original requested scope was: MSAL browser UMD via CDN using OAuth PKCE without a client secret; redirect login for standalone PWA windows; configurable client ID and origin/path redirect URI for localhost/GitHub Pages; `User.Read` plus a choice of `Files.ReadWrite` or `Files.ReadWrite.AppFolder`; Graph list/upload/download helpers; service-worker NetworkOnly handling for Microsoft identity and Graph; sign-in/out, file list, upload and download UI; README Entra redirect-URI setup. Still-open choices were app-folder vs full-drive access and personal vs work/school Microsoft account. Do not build it unless the user confirms scope and access needs.

### Deployment / release follow-up

- [ ] Verify the Stage 3 reminder about the wrong GitHub repo: confirm the intended repository with the user, inspect current deployment status, and resolve the upload/CI issue only if it is still present. Never push or deploy without the user's instruction.
- [ ] Verify whether the previously prepared INTEG launch-feedback patch (`css/integ.css`, `js/integ-view.js`) was uploaded/applied; revise only if the user reports a remaining issue.

### Items to close as complete or superseded after verification

- [x] Confirm old Stage 3.10 Phase 1 checklist requirements are already present in 0.33 (track-aware topics, editor, Notes/Theory/Drills, discussed date, confidence, weighted mastery, coverage, review flag); close stale unchecked copies rather than rebuilding. Evidence: `js/integ-topics.js`, `js/integ-view.js`, and Stage 3's shipped-in-0.33 record.
- [x] Confirm the old Stage 3.8.0 page-by-page audit is fulfilled by `STAGE3_AUDIT.md` and the 0.31 navigation cleanup; carry forward only concrete remaining decisions. Evidence: audit exists; current `js/main.js` has the post-cleanup navigation.
- [x] Close stale Stage 3 open questions against the shipped app and newer user decisions: Tickmark name/tagline; Analytics sequencing; which calendar facts/planner links matter; INTEG calendar/hour rules; and the TOS spreadsheet's inconsistent total rows. Record only questions that are genuinely still open. Outcome: Tickmark branding and v0.38 Analytics sequence are present; one combined Calendar exists; current planner rules are carried into 4.4; the old spreadsheet totals are superseded as the mapping source by the official PDF plus user's corrected workbook. Calendar entry links from INTEG and planner details remain open in 4.4.
- [x] Confirm personal events, one master calendar, and one Workspace planner shipped in 0.31; the old unchecked 3.6 personal-events line should not be treated as new work. Evidence: `js/calendar.js`, `js/views.js`, and active routes in `js/main.js`.
- [x] Review the old 3.8.5 FAR-only TOS tree proposal against the broader user-catalog design in 4.1; the newer design supersedes the old one-tree/FAR-only scope.
- [x] Resolve or close the vague Stage 3 item “Other recommended features after review” using the current audit; do not invent features from that placeholder. Outcome: closed as non-actionable; user can add concrete requests later.
- [x] Confirm the Stage 2 coursework interview/task is superseded by the shipped INTEG tracker. Evidence: tracker UI/source and Stage 3's shipped-in-0.33 record.

## 4.6 — Per-phase design and launch gate

- [ ] For the phase being launched, all relevant carry-over dependencies are classified and the phase scope is explicit.
- [ ] For the phase being launched, design, affected screens/data, migration/backup, error states, privacy, and acceptance criteria are complete.
- [ ] Inputs and mappings needed by that phase are validated; ambiguity pauses migration/launch until resolved.
- [ ] The user reviews and explicitly approves the design and launch of this phase. Do not change feature code before that approval.
- [ ] After launch, verify that phase against its acceptance criteria and update the backlog before launching the next dependent phase.
- [ ] Later Stage 4 phases may remain undesigned while an approved earlier phase launches; approval is phase-specific, not blanket approval for the whole stage.

## Decisions and pending inputs

- **Decided:** `Notes Reference.xlsx` is the visible user-owned notes/topic catalog, despite its title. The separate BOA PDF is the internal official TOS/weight reference.
- **Received:** subject-prefixed copy created from `Notes Reference.xlsx`; source workbook is unchanged. User confirmed **Topics**, Tickmark subject prefixes, flat list, full IDs throughout, temporary IDs for in-app additions, Analytics' simple subject average, and that current app data is test data not requiring migration.
- **Decided:** Hide all lettered section rows; use the crosswalk workflow above. The user approved auto-accepting clear one-to-one same-subject matches and reviewing partial/split/moved/ambiguous matches; show separate official section weights when a topic maps to multiple TOS sections.
- **Received/applied:** user-edited CSV responses. IGNORE marks headings excluded from Topics; MERGE sums section weights for two topics in one lecture note; AVERAGE takes the arithmetic mean when one note maps to multiple TOS sections. The revised workbook records all 206 decisions, with 198 active topics and no unresolved mappings.
- **Completed:** user approved the revised workbook and launched Phase 4.1 with “all good”; 0.39.0 implements the catalog and crosswalk tags.
- **Proposed, needs user review:** 85% of CPALE planning follows official weights; remaining 15% is adaptive/manual flexibility.
- **Open:** review of exact/partial/moved/unmatched official mappings and shares; cross-subject normalization.
- **Decided for 4.2:** INTEG Recall is separate from Notes/Theory/Drills, the existing Review flag, and Analytics mastery; free-write before reference reveal; ratings are Forgot / Partly remembered / Got it; first due is one day after the first attempt and the following due is three days after the second attempt, each counted from actual completion; calendar due dates on Sunday move to Monday; missed recalls remain overdue; early manual recalls count and schedule from actual completion; an urgent topic can use the existing INTEG block; recall data is local and deletable. See the 4.2 section for details.
- **Decided for 4.2:** `Forgot` during either fixed checkpoint does not add an extra retry; keep the next fixed checkpoint. A topic-linked quiz/exam before a recall's due date pulls that recall to the last eligible study day before the assessment; it counts as the attempt and the next interval starts from completion. No mass pull-forward from an untagged subject-wide assessment.
- **Completed for 4.2:** user approved the 1/3/7/14/30-day ladder, evidence adjustment and topic-linked assessment pull-forward, then launched the phase. 0.40.0 implements the agreed behavior. Source document reading and Gemini comparison remain open under 4.3.
- **Open:** file access and optional local storage model; supported URL/auth behavior; OCR; source references; backup behavior.
- **Open:** Gemini model, secure endpoint/hosting, cost controls, and reuse of the existing service.
- **Open:** non-manual INTEG allocation and final cross-track Analytics presentation.
- **Open:** status and scope of Testbank, shared sync, OneDrive integration, architecture cleanup, and GitHub deployment follow-up.


### Phase 4.4 (part 1) — Planner rules (shipped in 0.41.0)

**Approved rules built in this phase:**

- [x] **INTEG window.** `resolveIntegEnd()` uses the date you type, else the later of the class term end and the last INTEG assessment. Before that date INTEG is first; after it CPALE takes every free hour. An empty date keeps INTEG first.
- [x] **One allocation rule.** `allocateDay()` gives CPALE its daily slice (default 1 h) and INTEG the rest inside the window. No saved plan reserves or locks hours, so re-planning always starts from free time. `allocateDays()` keeps the CPALE weekly minimum as a warning only; it never cuts INTEG.
- [x] **Sundays off.** `sundaysOff` forces 0 h on Sunday and the Sunday field shows "off". `DEFAULT_PLAN.hours[0]` is now 0.
- [x] **One plan, one Suggest, one preview.** The Planner holds both tracks. Each day shows CPALE rows and the INTEG block together, with the day total against free hours.
- [x] **Day totals are visible and enforced.** `dayLoad()` warns when saved minutes pass the free hours. Editing minutes never silently trims.
- [x] **Subject by need, not rotation.** `plan-rules.js` scores: class today (100), class yesterday/reinforce (92), class tomorrow (88), nearest assessment within 7 days, then weakest mastery. Subjects with no open topic are skipped, and a subject studied in the last two days gives way. A day with no room uses no turn.
- [x] **Recalls inside the INTEG day.** Due and overdue recalls take their minutes first (capped at half the block), then new topics fill the rest. Topic and recall length are settings.
- [x] **Class reinforcement.** A subject with class yesterday is picked to reinforce it, and a class today is studied the same day.
- [x] **Removed the ranking screen.** The "My order / Weakest first" list with up/down buttons and "no result" rows is gone.
- [x] **Missed work stays visible.** Missed CPALE and INTEG items stay in the Planner with a re-plan button.

**Checks run:** `node tests/plan-rules.test.mjs` (passes), the 0.40.1 model test still fails at `round trip integ` exactly as it did before this phase, and every route opened in a browser with no console errors and an empty error log.

**Still open from this phase:** the INTEG plan and the CPALE plan are shown together but still stored in separate places (left as is on purpose: merging means a database migration for no visible gain). Ticking an INTEG plan item writing to the Tracker was built in 0.44.3.

### 0.42.3 (built)

- [x] **Word notes open as a page, not as a form.** A DOCX now has two views. **Document** (the default) shows the file like Word does: headings, the two-column table layout, green section bars and bullet lists, on a white sheet. **Text passages** keeps the tick list for the compare. A PDF opens in **Page view** (the real page) and still has **Text passages**.
- [x] The document HTML is cleaned first: no scripts, links, images or inline handlers reach the page.
- [x] Still device files only. A OneDrive or web link is not fetched.

## Phase 4.6 — Text recognition and annotation in page view

**Decision (user):** the notes are typed in Word and saved as PDF, so the PDF already holds real text. **OCR is not built.** Section 2 and build step 4.6c stay on the shelf, in case you ever scan a page.

Reference: Adobe Acrobat Reader and Edge PDF reader. Everything stays on the device. Nothing is sent anywhere, not even for OCR.

### 1. Text layer (the base for every tool)

- A PDF page draws two layers: the canvas (pixels) and a text layer (spans).
- Text layer source, in order:
  1. The page's own text from PDF.js (`getTextContent`). Most notes have it already.
  2. **OCR** when the page has little or no text (a scanned page).
- Spans are placed with the item transform, scaled to the page width, and made selectable with `user-select: text`. A text selection gives rectangles (one per line of the range), so highlight and underline follow the words exactly.
- New module `js/text-layer.js` (pure): `itemsToSpans(items)`, `ocrToSpans(words, pageSize)`, `normalizeRects`, `rectsFromSelection(range, host)`. Tested in `tests/text-layer.test.mjs`.

### 2. OCR (scanned pages)

- Engine: **tesseract.js 7**, fully local. Files bundled in `vendor/tesseract/`:
  - `worker.min.js` (about 100 KB)
  - `tesseract-core-lstm.wasm.js` + `.wasm` and the SIMD build (about 2.9 MB each; the worker picks one)
  - `lang/eng.traineddata.gz` (fast English, about 2 MB)
  - total about 6 MB, cached by the service worker after the first use
- Flow: **Recognize text on this page**, or **Recognize all pages** with a progress bar and Cancel. Each page renders at 2× width into an offscreen canvas, OCR runs in a worker, word boxes become spans. The result is saved in the document record (`ocr: { <page>: { words, at, engine } }`), so a page is recognized once.
- The page shows "Recognized text · 412 words" and the text layer becomes selectable.
- If the page already has text, the button says "This page already has text" and no OCR runs.
- Limits: English only for now; handwritten text is not read; OCR of a dense page takes about 3 to 10 seconds on a phone.
- The OCR files count toward the ZIP size: the upload goes from about 900 KB to about 7 MB.

### 3. Annotation tools

- Toolbar above the page: **Select · Highlight · Underline · Note · Pen · Rectangle · Ellipse** plus a colour picker (yellow, green, pink, blue). Nothing is active by default.
- **Highlight / Underline**: select text with the tool on, the app keeps the line rectangles, draws them under the text (multiply blend for the highlight), and saves them.
- **Note**: press the page, a small box opens; type; it shows as a pin. Press the pin to read or edit it.
- **Pen**: freehand strokes, smooth path, pressure ignored.
- **Rectangle / Ellipse**: drag to draw. Ellipse gives the "encircle" look.
- **Undo**, **Delete** (toolbar), and **Clear page** in a menu. Delete removes the selected mark; press a mark with Select to select it.
- All annotations are drawn on an SVG layer over the page, so they zoom and scroll with it and stay sharp.
- Coordinates are stored **normalised** (0 to 1 of the page box), so the same marks line up at any screen size and any zoom.
- Record: saved in the document record as
  `annots: [{ id, page, type, color, rects: [[x,y,w,h], …], path: [{x,y}, …], note, createdAt }]`.
  Save is debounced and written to `docs`, so it needs no migration.
- A page badge shows the mark count. The Topics row can show "3 marks" later.

### 4. Screens and links

- Page view gets: the toolbar, the page, the note pins, and "Recognize text" when the page has no text.
- No new route. The reader is still `#/reader?doc=<id>` or `#/reader?topic=<id>`.
- Touch: one finger draws when a tool is active, scrolls when Select is active. Pinch zoom keeps working.

### 5. Data, backup and privacy

- Annotations live in the `docs` store, so a JSON backup does **not** carry them (same rule as the note files).
- OCR runs locally in a worker. No key, no Gemini, no network after the first load of the OCR files from the app itself.
- Removing the document removes its marks too (one confirm says so).

### 6. Acceptance

1. A scan-only PDF: press **Recognize text on this page**; words appear, a highlight over a sentence stays on the line after a reload.
2. A normal PDF: select a sentence with Highlight on; a yellow box follows the words; Undo removes it.
3. Pen, rectangle and ellipse marks stay in place after a reload, a zoom change and a phone rotation.
4. A note pin saves text, reopens with the text, and deletes.
5. The error log stays empty, and the app works with the network off after the first OCR.
6. The OCR files load from `vendor/`, never from a CDN (check the network panel).

### 7. Build order

- 4.6a: text layer for digital PDFs, Highlight, Underline, Undo, delete (0.44.0).
- 4.6b: Note, Pen, Rectangle, Ellipse, colours (0.45.0).
- 4.6c: OCR for scanned pages (0.46.0).

Each part gets its own zip. Nothing is built before you approve this design.

### 4.6a and 4.6b — built in 0.44.0

- [x] **Text layer.** Each page draws selectable spans over the page pixels, from the PDF's own text. Nothing is sent.
- [x] **Highlight and Underline** on a text selection. One bar per line, merged.
- [x] **Note** pin with text, **Pen**, **Rectangle** and **Ellipse** (encircle).
- [x] Four colours, **Undo**, and **Select then Delete** for one mark.
- [x] Positions are stored between 0 and 1 of the page box in `docs.annots`. A reload, a resize or a phone rotation keeps every mark on the same words.
- [x] New module `js/annots.js` with 11 unit checks (`node tests/annots.test.mjs`).
- [x] Tested in the browser on a 1-page PDF: a 3-line highlight stayed after a reload, an ellipse and a note pin drew, Select then Delete removed the ellipse, the write reached IndexedDB and the error log stayed empty.

Open: zoom (pinch or a zoom slider) is not added. Marks work at the current page width. Text selection over a very dense page can be slow on a phone.

### 0.44.2 — underline, erase, steady view (built)

- [x] **Underline fix.** The line now sits under the words, at 90% of the line box, about 2 px thick, instead of across the middle of the line.
- [x] **Erase tool.** The tool row has **Erase**. Press any mark — highlight, underline, note pin, pen, box or ellipse — and it is removed at once. Undo and Select > Delete still work.
- [x] **The view no longer jumps.** Marks redraw on their own layer, so the page is not rebuilt. When a full redraw is needed (tool change, Select + Delete), the scroll of `#main` is put back.
- [x] Checked in the browser: scroll stayed at 300 while switching tool and drawing; an underline stayed under its two lines; Erase removed an underline and an ellipse; the saved record matched the screen; tests pass.

### 0.44.3 — plan ticks reach the Tracker; over-budget checked (built)

- [x] **INTEG plan tick → Tracker.** Ticking an INTEG plan item now writes to each topic in it: the minutes (split over its topics), the plan date, and the tick date. The Tracker shows `Plan N min` under the topic's progress bar, and the topic stops counting as idle, so "Need review" clears. A phase is not ticked: phases stay the user's own claim, so mastery does not change. Unticking takes the minutes back; a second tick adds nothing.
- [x] Decision (user asked to execute; assistant chose): a tick records the study. If the user wants a tick to also mark a phase, that is a separate change.
- [x] **Over-budget warning already counts edited INTEG minutes.** No code change. Checked in the browser: saved INTEG item 180 min on a 240 min day → no warning; edited to 300 min → "12-12 is 1.0 h over"; edited back to 120 min → warning gone.
- [x] `planTick`/`planUntick` are pure functions with 8 new checks in `tests/plan-rules.test.mjs`.

### 0.44.4 — smoother PDF reader and annotations (built)

Reference the user named: the Microsoft Edge PDF viewer.

- [x] **Continuous scroll.** All pages scroll as one column, with a page box, previous/next, and only the pages near the screen drawn, so a long note stays light.
- [x] **Zoom.** Minus/plus, a percent label (100% = 96 dpi, as in Edge), Fit width / Fit page, Ctrl+wheel and trackpad pinch around the cursor, two-finger pinch on touch. The page is redrawn sharp on high-density screens once the zoom settles.
- [x] **Select text, then pick a colour.** Selecting words opens a small bar above them: four highlight colours, Underline, Copy. The Highlight and Underline tools still apply on release. Text selection no longer jumps, and highlight bars hug the words (one tidy bar per line).
- [x] **Smooth pen.** Strokes are smoothed while you draw and saved with the same curve, so nothing changes on release. Three thicknesses, five ink colours. Shift keeps a box square and an oval round.
- [x] **Erase by dragging** across marks (one Undo restores the whole sweep). Notes are typed in a small box on the page, not a browser pop-up.
- [x] **Press a mark to select it:** change its colour, edit a note, or delete it (Delete key or the bin). Undo and Redo work across all pages (Ctrl+Z, Ctrl+Y).
- [x] **No more rebuilds.** Changing the tool or colour, adding a mark or undoing no longer redraws the page or moves the scroll. Switching to Text passages and back keeps the place. Full screen button (Esc leaves).
- [x] Keys when the pointer is over the page: V select, H highlight, U underline, P draw, E erase, N note, R box, O oval.
- [x] Old marks still open. Fixed: Replace with another file no longer carries the previous file's marks into the new one.
- [x] New module `js/pdf-pane.js`; `js/annots.js` gains helpers; `js/reader-view.js` now only mounts the viewer. 13 new unit checks in `tests/viewer-helpers.test.mjs`. Tested in a browser on a 4-page PDF (desktop and phone size): select, highlight, underline, pen, box, oval, note, erase, undo and redo, reload, zoom, fit, full screen.
- [x] **0.44.5 — Find in document.** Ctrl+F (or the magnifier) opens a find box on the page view: match count, Enter / Shift+Enter or the arrows to step (wraps round), the current match in orange and the rest in yellow, Esc closes. Searches all pages, ignores case, matches across line breaks. F3 steps too.
- [x] **0.44.5 — Notes.** A note pin can be pressed with the Select, Highlight, Underline or Note tool to open it (a pin under a pen stroke or box still opens). Hovering a pin shows its text. The note box is scrolled fully into view when the pin is near the bottom of the screen.
- Not included: moving a mark after it is drawn, a highlighter-style pen, OCR (still shelved).


### 0.45.0 — spaced repetition: ease, scores, board date (built for INTEG; CPALE next)

Goal behind it: retention, and topping the boards. Board date 22 October 2027 (the exam date in Settings is used; this is the fallback).

- [x] **Results come from a score.** After a review you enter questions right out of the total. Got it is 90% or more (setting, 92% if you raise it), Close is 85% to under 90%, Weak is below 85%. At least 10 questions count (setting); 20 is better. The old three buttons stay as "No questions this time? Rate it yourself". The typed recall is now optional (Go to my score).
- [x] **Ease per topic.** New topics walk 1 day, 3 days, then 7 after Got it (4 after Close). After that: Got it = previous gap x ease (starts 2.0, +0.05 each time, kept between 1.3 and 2.6; counted from the real gap if you were late, at most double). Close = same gap, ease -0.10. Weak = a lapse: 1 day, 3 days, then 40% of the old gap (at least 3), ease -0.20. A Weak in the first steps restarts them and is not a lapse. Four lapses mark a topic "Re-read notes".
- [x] **Evidence nudge.** Tracker mastery and quiz accuracy (last 30 days, 5+ questions) multiply growth only when both exist and agree: both 80%+ is x1.15, both under 60% is x0.8.
- [x] **Board date.** No gap longer than half the days left, so reviews tighten towards the exam and every topic is reviewed in the last week.
- [x] **Sundays and crowding.** A Sunday date moves back to Saturday for gaps of 3+ days (forward to Monday for shorter). Gaps of 7+ days may move one day to a lighter day.
- [x] **Pass-rate adjustment.** Over the last 20 reviews (at least 10): under 80% at or above the re-study line makes new gaps 10% shorter, over 95% makes them 10% longer. Switch in Plan settings. The Planner shows the figures.
- [x] **First review is automatic.** Ticking an INTEG plan item schedules the topic's first review for the next study day if it has none (untick removes it). It also shows in the Tracker and the Calendar.
- [x] **Planner.** Review length defaults to 30 minutes (a length you typed yourself is kept). Reviews are ranked by how late they are for their own gap, then lapses, then weak results. A block that fits one review always gets one (cap is still half the block). New panel "Reviews coming up": eight weeks of reviews already scheduled with hours (warns over half a week), retention figures, and topics to re-read. New settings: Got-it line, Re-study line, Questions to count, Adjust gaps from my results.
- [x] **Weak lowers confidence** to Low in the Tracker (a topic with every phase ticked is still not flagged by the existing rule).
- [x] **Existing reviews carry over.** Old recalls are replayed through the new model the next time you finish a review on that topic. Their stored next dates stay until then.
- [x] Tests: `tests/recall-engine.test.mjs` (26), `tests/plan-recall.test.mjs` (6), `tests/viewer-helpers.test.mjs` (13). Browser-tested: old history, scored and manual reviews, short sets refused, Weak, tick and untick, planner panel, calendar.
- [ ] **CPALE reviews** on the same model (198 topics, exam weight in the ranking, a subject floor).
- [ ] Review scores do not yet feed Assessment History or quiz accuracy.
- [ ] The 0.40.1 `round trip integ` model test: the test file was not in the zip. Upload tests/model.test.mjs to chase it.
- [ ] 85/15 CPALE split: set aside. Reviews and weight x need cover it.

## Phase 4.7 — Gemini Testbank (design for review)

**Status: design written for review. No feature code until you approve it.**

**Purpose:** make practice quizzes from your own test files. Import a test file, let Gemini split it into questions and tag each one with your Topics catalog, check the result, then build a quiz by topic, mix or subject. You can also export one quiz as a standalone HTML file that scores itself, offline.

**This stays separate from Recall.** A Testbank quiz is practice. It does not tick Notes/Theory/Drills, does not change a recall rating, and does not send note documents. The only thing it may feed is the quiz accuracy that Recall and the Planner already read.

### 1. What a test file is

- You choose the file from this device. The bytes stay on the device, the same rule as the note reader.
- First supported types: **PDF** and **DOCX** with real text. Same limits as the reader: 25 MB per file, clear message for a scanned PDF with no text.
- **CSV** with a `question` column comes next, because it imports with no AI cost. Not in the first build.
- No web address and no OneDrive fetch. A link on a topic row only names the file.

### 2. Data model (migration 11, add only)

- New store `testfiles` (file bytes and file name), kept **out of** `DATA_STORES`: a JSON backup does not carry test files, same rule as `docs`.
- New stores `questions` and `quizRuns`, kept **inside** `DATA_STORES` so they are backed up and restored.
- Question record: `id`, `sourceId`, `subject`, `topicIds[]`, `type` (`mcq` | `truefalse` | `identification`), `stem`, `choices[{key,text}]`, `answerKey`, `explanation`, `aiConfidence`, `accepted`, `edited`, `createdAt`, `hash`.
- Quiz run record: `id`, `builtAt`, `startedAt`, `finishedAt`, `subject`, `topicIds[]`, `count`, `correct`, `accuracy`, `items[{questionId, choice, correct, ms}]`, `savedAssessmentId`.
- `hash` is a short hash of the normalised stem. It blocks the same question twice from the same file.

### 3. Import: text, then questions

1. **Read the text.** The reader's PDF.js and Mammoth loaders are reused; a small pure module `js/testbank-text.js` turns pages into plain text with page numbers.
2. **Pick a mode.**
   - **Sort and tag** a test file that already has clear question blocks (numbered items). Cheaper: the app splits on numbers first, and Gemini is asked only to tag topics and answers.
   - **Extract with AI** for a messy file. Gemini is asked to return question blocks.
3. **Chunk the request.** At most about 8,000 words or 40 questions per call. A 100-question file is 3 calls, shown as a progress bar with **Cancel**. One press, no retry loop.
4. **Show what leaves the device** before the first call: file name, word count, number of planned calls. Nothing is sent until you press **Send to Gemini**.
5. **Answer keys.** If the file has no answers, Gemini may propose them. Every proposed answer is marked `AI answer — check it` and cannot pass review unmarked.
6. **Review screen.** A table of questions: stem, choices, answer, topic, keep/remove. You can edit any field and set the topic from the existing catalog picker. Duplicates show `Already in the bank` and are removed by default. **Accept all shown** and **Accept ticked** are the only ways into the bank; nothing is written before that.

### 4. Quiz builder

- Filters: subject, topics (multi), number of questions, type, and **Mix**: `Random`, `Weakest topics first` (uses existing mastery, never the official weight), `Not quizzed yet`.
- Shuffle questions and choices. Show how many questions match before you build.
- A quiz can be saved as a named set so the same mix is one press later. Saved sets are records in `questions` metadata, not a new store.

### 5. Quiz runner

- New page `#/quiz`. One question at a time, or a scroll list if you pick it. The answer is hidden until you submit that question.
- Answers autosave locally, so closing the app does not lose a run.
- At the end: score, per-question review with the correct answer and the explanation, and **Retake only the wrong ones**.
- **Results into Assessment History: your decision.** If on, the run writes one assessment with one row per topic, so it counts as quiz accuracy evidence for Recall. If off, the run lives only in `quizRuns`. Never both.

### 6. Export a standalone HTML quiz

- One `.html` file, no network, no key, no link back to Tickmark.
- Choices: **Immediate feedback** or **Score at the end**; include answers and explanations, or leave them out.
- Self-scoring in plain JavaScript. Print-friendly. The file is built from a pure template function in `js/testbank-export.js`, so a Node test can check it.
- Your questions leave the app only as this file, by your own download. Nothing is uploaded.

### 7. Screens and routes

- New nav group **TESTBANK** with one page `#/testbank`: Library (files, question counts, per-topic counts), Import, Build, and Runs.
- `#/quiz` is the runner, reached from Build or from a saved set.
- Settings gains **Testbank and AI**: reuse the existing key, model and call counter block. No second key, no second provider.

### 8. Errors, limits, privacy

- Error cases with a clear message and no data change: no key, bad key, 429, offline, file with no text, file too large, Gemini JSON that does not parse, a call cancelled mid-way.
- A cancelled or failed import keeps the questions already accepted and writes nothing else.
- The key stays in IndexedDB on this device, as decided for 4.3. It is never in the repo, the ZIP or a backup.
- Cost guard: calls are counted per day and shown before you send. No background calls, no retry loop.

### 9. Backup and migration

- Migration 11 creates `testfiles`, `questions`, `quizRuns`. Old backups restore with empty stores.
- A backup carries questions and runs, not the source files. Settings says this in one line.
- Deleting a test file asks first and removes its questions, its runs stay as history without the source.

### 10. Acceptance criteria

- [ ] A PDF and a DOCX test file open, and the app shows the planned calls and word count before anything is sent.
- [ ] A 60-question file comes back as editable questions, in page order, with no duplicate stems.
- [ ] A question with a proposed AI answer cannot be accepted until it is marked checked.
- [ ] A question gets a topic from the catalog, and the topic count on the library page matches.
- [ ] A built quiz uses only the chosen subject, topics and mix, and shuffles questions and choices.
- [ ] A run survives a reload, and its score matches the per-question review.
- [ ] With results-to-Assessment-History on, one assessment is written; with it off, none is.
- [ ] An exported HTML quiz opens with the network off, scores itself, and contains no key and no link to Tickmark.
- [ ] A backup made before this phase still restores; a backup after it restores questions and runs.

### 11. Build order (each part is its own zip, each needs approval)

- **4.7a — 0.46.0:** `testfiles` and `questions` stores, text read, sort/tag mode, review screen, accept into bank. `tests/testbank.test.mjs`.
- **4.7b — 0.47.0:** AI extract mode, chunking, progress and cancel, duplicate blocking.
- **4.7c — 0.48.0:** quiz builder, runner, saved sets, optional Assessment History write.
- **4.7d — 0.49.0:** HTML export.
- **Later:** CSV import, CPALE/INTEG split views, spaced review of missed questions (only if you ask).

### Decisions needed from you before 4.7a

- [x] **Scope of the first build.** My recommendation: 4.7a only, because it is useful with no AI cost (sort and tag a clean file), and it proves the review screen before AI extraction lands.
- [x] **File types.** My recommendation: PDF and DOCX first, CSV later.
- [x] **Where quiz results go.** My recommendation: a setting, default **off**, so a practice quiz never changes your Assessment History by surprise.
- [x] **AI answers when a file has none.** My recommendation: allow, always marked and always checked by you. The other choice is to refuse and ask you to type the key.
- [x] **Send size.** My recommendation: 8,000 words or 40 questions per call, with cancel.
- [x] **Model and key.** My recommendation: reuse the 4.3 device key and `gemini-2.5-flash`. No proxy.
- [x] **Keep the source file.** My recommendation: yes, on the device only, so re-import needs no file pick. Never in the backup.

### 12. Decisions approved (14 December 2026)

All seven decisions are approved as recommended.

| # | Question | Approved answer |
|---|---|---|
| 1 | Scope of the first build | 4.7a only, then a new approval for each later part. |
| 2 | File types | PDF and DOCX first. CSV comes after 4.7d. |
| 3 | Where quiz results go | A setting, default **off**. A practice quiz never changes Assessment History by surprise. |
| 4 | AI answers when a file has none | Allowed, always marked `AI answer — check it`, and you must mark each one checked before accept. |
| 5 | Send size | 8,000 words or 40 questions per call, with **Cancel**. |
| 6 | Model and key | Reuse the 4.3 device key and `gemini-2.5-flash`. No proxy, no second key. |
| 7 | Keep the source file | Yes, on this device only. Never in a backup, the ZIP or the repo. |

### 13. Build detail — 4.7a (version 0.46.0)

**Goal:** a test file becomes questions in the bank with no AI call. The AI modes come in 4.7b.

**Database (migration 11, add only).**

| Store | In the JSON backup | Record |
|---|---|---|
| `testfiles` | No, same rule as `docs` | `id`, `name`, `kind` (`pdf` or `docx`), `size`, `subject`, `words`, `addedAt`, `questionCount`, `data` (bytes) |
| `questions` | Yes, added to `DATA_STORES` | `id`, `sourceId`, `subject`, `topicIds[]`, `type`, `stem`, `choices[{key,text}]`, `answerKey`, `answerText`, `explanation`, `aiConfidence` (null in 4.7a), `accepted`, `edited`, `createdAt`, `hash` |
| `quizRuns` | Yes, added to `DATA_STORES` | Created empty now so 4.7c needs no second migration. |

- `id` for a question: `q` + time in base 36 + 3 random characters. `sourceId` is the test file id (`tf…`).
- `hash` is a 32-bit FNV-1a hash of the stem, in base 36. It ignores case, spaces and punctuation. It is checked again on accept, so an edited stem gets a fresh hash.
- A full reset deletes `testfiles` by hand, like `docs`.
- Old backups restore with empty `questions` and `quizRuns` because `validateBackup` gives an empty list for a missing store.

**Reading the file (`js/testbank-files.js`).**

- `checkFile` from `doc-text.js` does the checks: type, empty file, 25 MB limit.
- PDF: the same PDF.js build and worker as the reader. Text runs become lines by their vertical position.
- DOCX: the same Mammoth build as the reader. `p`, `li` and heading text become lines.
- No text found: clear message about a scanned or image-only file. Nothing is saved.
- The bytes are kept in memory until accept, so a discarded import leaves no record.

**Splitting the text (`js/testbank-text.js`, pure, no DOM).**

1. A line starts a new question when it is a number, then `.`, `)` or `-`, then a space: `1.`, `12)`, `Q3:`, `Question 4.`. Numbers have 1 to 3 digits, so `2020.` and `1.5` do not match.
2. Choices are lines `A.`, `(B)`, `C)` or `D:`, in letter order from A. A line after a choice continues that choice.
3. A file with choices on one line is split on the letter marks, when at least two marks start at A.
4. Answer lines: `Answer: B`, `Ans. 2`, `Correct answer: C`, `Key: D`. A single letter becomes `answerKey`. A full choice text is matched to its letter. Any other text becomes `answerText`.
5. Explanation lines: `Explanation:`, `Why:`, `Reason:`, `Rationale:`, plus the lines after it.
6. Type: two choices that are both True/False become `truefalse`; two or more choices become `mcq`; no choices become `identification`.
7. No numbered blocks at all: the app splits on blank lines and shows `No question numbers were found. The app split on blank lines. Check the order.`
8. `stemHash` makes the duplicate check. `markDuplicates` flags a question when its hash is already in the bank or is earlier in the same import.
9. Statistics before accept: word count, question count, planned AI calls (`ceil(words / 8000)`).

**Review screen (`js/testbank-view.js`).**

- The page has two tabs: **Library** and **Import**. The nav group **TESTBANK** opens `#/testbank`.
- Import shows the subject picker, the file button, then a summary line: file name, size, pages, words, questions found, planned AI calls. It says in one line that 4.7a sends nothing to Gemini.
- One row per question: keep tick, stem (editable), choices (editable, one per line as `A. text`), answer (letter for MCQ, text for identification), explanation, and a topic picker from the live catalog of that subject.
- A duplicate row shows `Already in the bank` and starts unticked.
- Nothing is written before **Accept ticked** or **Accept all shown**. A question with no answer cannot be accepted; the screen says which row needs one.
- **Discard** clears the review and writes nothing.
- Library lists each file with its subject, size, question count and date, and one Remove button. Remove asks first, deletes that file's questions, and leaves the other files alone. Library also shows the bank total, the count without a topic, and the count per topic.

**Files.**

- New: `js/testbank-text.js`, `js/testbank-files.js`, `js/testbank.js`, `js/testbank-view.js`, `tests/testbank.test.mjs`.
- Changed: `js/db.js` (schema 11), `js/backup.js` (`questions`, `quizRuns` in `DATA_STORES`), `js/main.js` (nav and route), `js/views.js` (one Settings line), `css/app.css` (review row), `js/version.js` and `sw.js` (0.46.0 and the four new assets), `tests/model.test.mjs` (the backup round-trip fixture now lists every store that `DATA_STORES` holds).

**Tests (`tests/testbank.test.mjs`).** Numbered split; inline choices; answer letter and answer text; true/false; identification; explanation; stem hash stability; duplicate flag; blank-line fallback; choice editing parser; schema version and store names; app version equal in `version.js` and `sw.js`.

**Not in 4.7a.** No Gemini call, no AI extract, no chunking, no quiz builder, no quiz runner, no HTML export, no CSV, no results in Assessment History. `quizRuns` stays empty until 4.7c.

### 14. Build detail — 4.7b (version 0.47.0)

**Goal:** a messy test file becomes questions with Gemini, in parts, with a progress bar and Cancel.

**Mode choice.** After the file is read, the Import tab shows the word count, the local question count and the planned calls. It then offers three buttons:

- **Review the local split**: the 4.7a path. No network.
- **Extract with Gemini**: opens a confirm panel first.
- **Choose another file**: clears the import.

The local read happens on pick, so the word count and call count are known before anything is sent.

**Parts (`js/testbank-ai.js`, pure).**

- `chunkText` joins paragraphs up to 8,000 words per call. A paragraph bigger than one call is cut by words. Blank text gives no calls.
- `buildExtractPrompt` sends: the subject, the part number and total, the 40-question limit, the JSON shape, the answer rule, and the text between `"""` marks.
- The JSON shape is `{"questions":[{"stem","choices":[{"key","text"}],"answer","explanation","aiAnswer"}]}`.
- `parseExtract` accepts a plain array, a `{questions:[…]}` object, or a code fence. Bad JSON gives an error and writes nothing. An item with no stem is dropped.
- Choices may be strings or objects; letters are assigned in order when they are missing. A full answer text that matches a choice becomes that choice's letter.
- `aiAnswer: true` stays on the question. The review screen marks it `AI answer — check it`.

**The call.**

- `generateJson` in `js/gemini.js` is the 4.3 call with a larger output limit (8,192 tokens for extract, 1,200 for the reader). One call per part, one after another. No retry.
- The key and model are the 4.3 device settings. No second key, no proxy.
- Each successful call adds one to the daily call counter shown in Settings.
- The confirm panel lists the file name, pages, words and the number of calls before the first send.

**Progress and cancel.**

- A progress bar shows `Call N of M` and fills after each part.
- **Cancel** aborts the call in flight. The parts already received go to review, and the screen says where it stopped. Nothing is written to the bank.
- A failed call stops the run. The questions already received are kept for review. No automatic retry.

**Duplicates.** A question whose stem hash is already in the bank, or is earlier in the same run, is blocked: it is not shown for review, and the count `N duplicate(s) from Gemini were skipped` is shown.

**Review.** Same table as 4.7a. An AI answer has an `I checked this answer` tick. Accept stops with `Check N AI answer(s) first` while any ticked row has an unchecked AI answer, so no question is dropped without a word. Editing an answer does not tick the box for you.

**Files.** New: `js/testbank-ai.js`, `tests/testbank-ai.test.mjs`. Changed: `js/gemini.js` (shared `generateJson`), `js/testbank-view.js` (mode choice, confirm, progress, cancel, AI answer check), `js/version.js` and `sw.js` (0.47.0 and one new asset), `tests/testbank.test.mjs` (version string).

**Tests (`tests/testbank-ai.test.mjs`).** Part size and the 8,000-word cap; one huge paragraph; empty text; prompt contents; plain array; object and code fence; AI answer flag and explanation; full answer text; prose refused; item without a stem dropped; empty list accepted.

**Not in 4.7b.** No quiz builder, no runner, no HTML export, no CSV, no results in Assessment History, no retry loop, no background send.

### 15. Build detail — 4.7c (version 0.48.0)

**Goal:** build a practice quiz from the bank, answer it, and choose whether the result joins Assessment History.

**Builder (`Build` tab, pure parts in `js/quiz.js`).**

- Filters: subject, topics (none ticked means all), type, number of questions, mix.
- Mixes: **Random**; **Weakest topics first** (lowest self-rating on the question's topic first, unrated last); **Not quizzed yet** (a question used in an earlier run comes after one that was not).
- The weakest mix reads your 1-10 self-rating on the topic rows. It never reads the official TOS weight.
- The panel shows `N question(s) match this build` before you start.
- The build copies each question into the run, shuffles the choices, and cuts to the count. A run is a snapshot, so deleting a test file later does not break a saved run.
- **Save this build** keeps the filters and the count as a named record. Two extra buttons: **Start** and **Delete**.
- Saved builds live in `settings` under the key `testbankSets` (`{ key, value: [...] }`, the same pattern as `assessTypes`). The 4.7 design said "records in `questions` metadata"; a separate `settings` key is cleaner, because the `questions` store must hold questions only or every bank count would be wrong.

**Run record (`quizRuns`, from migration 11).**

`id`, `builtAt`, `startedAt`, `finishedAt`, `subject`, `topicIds[]`, `count`, `correct`, `accuracy`, `items[]`, `savedAssessmentId`.

Each item keeps `questionId`, `type`, `stem`, `choices[]`, `answerKey`, `answerText`, `explanation`, `topicIds[]`, `choice`, `correct` (`true`, `false` or `null`) and `ms`.

**Runner (`#/quiz?run=…`, `js/quiz-view.js`).**

- One question at a time. The answer is hidden until you submit that question.
- A choice question uses one big button per choice. An identification question uses a text box; case, spacing and punctuation are ignored.
- After submit: **Correct** or **Not correct**, the right answer, the explanation, then **Next question**.
- Each answer is saved on the device at once. Closing the app and opening the same run continues at the first unanswered question.
- The header shows the subject, `Question N of M`, how many are answered and how many are correct.
- **Save and leave** goes back to the Testbank; the run stays open.
- The result shows `X of Y correct` and the percentage, then a table of every question with your answer and the right answer.
- **Retake the wrong ones** starts a new run from the wrong items only, with their answers cleared.

**Results into Assessment History.**

- Setting: `testbankCfg.writeAssessments`, default **off**. The Build tab has the tick.
- When on, `finish` writes one assessment named `Testbank quiz` with one row per topic: `mode: 'count'`, correct and total from the finished questions.
- Name, subject, date and attempt number follow the Assessment History rules: the same name repeats as attempt 2, 3 and so on (`attemptInfo`).
- The type is the first enabled tool for the subject whose name contains "Quiz", else the first enabled tool.
- A question with no topic cannot join a breakdown. It is left out of the rows and counted in the notes. If no question has a topic, nothing is written and a message says so.
- When off, the run stays only in `quizRuns` and the Testbank.
- `savedAssessmentId` on the run marks the written assessment, so a finish is never written twice.

**Runs tab.** Every run, newest first: start time, subject, score or progress, status (`Open`, `Finished`, `Finished · in Assessment History`), **Continue** or **Open**, and **Retake wrong (N)**.

**Files.** New: `js/quiz.js`, `js/quiz-view.js`, `tests/quiz.test.mjs`. Changed: `js/testbank.js` (sets, setting, runs), `js/testbank-view.js` (Build and Runs tabs), `js/main.js` (`#/quiz` route), `css/app.css` (answer buttons), `js/version.js` and `sw.js` (0.48.0 and two new assets), `tests/testbank.test.mjs` (version string).

**Tests (`tests/quiz.test.mjs`).** Shuffle; filters; weakest order; not-quizzed order; item snapshot; count and matched; empty match; letter answer; text answer; score; wrong-only retake; assessment rows, notes, date, attempt, minutes; no topic and unanswered write nothing.

**Not in 4.7c.** No HTML export (4.7d), no CSV, no scroll-list mode, no spaced review of missed questions, no timer limit.

### 16. Build detail — 4.7d (version 0.49.0)

**Goal:** one quiz becomes one `.html` file that opens offline, scores itself, and does not need the app.

**Structure.** This follows the reviewer template the user supplied (`Reviewer-Master-Word-Paste-Template-v2.html`): sticky top bar with the answered count and a progress bar, exam head with subject tag, title, meta and coverage, topic pills, one banner per topic, question cards with A-D choices, a submit card, a summary modal with stats and weakpoints, wrong-only filter, reset, and a print style. The app name and any link back to it are absent.

**Data mapping (`js/testbank-export.js`, pure).**

- Input: a finished run, or a fresh build from the Build tab, plus the catalog topic list.
- Choice items: the exported choices keep their run order, and the answer becomes the letter of that position. So a shuffle cannot point at the wrong letter.
- True or false: two choices. Identification: a text box; case, spacing and punctuation are ignored.
- A question with no topic goes under `General`, last.
- Items are grouped by topic and numbered in page order.
- Answers on and a question has no usable answer: the item is left out and the count is reported. Answers off: the file is a question sheet with no scoring, and every item is kept.
- The storage key carries the title, the build date and the item ids, so two exported files never share answers.

**Page behaviour.**

- Two modes: **score at the end** (default) or **check each answer right away**. The export panel has both ticks: immediate feedback, and include answers and explanations.
- Answers save in `localStorage` under the file's own key, so closing the page does not lose a run.
- Submit with unanswered items asks first; they are scored as incorrect. After grading the page locks, shows the score, per-question rationale, wrong-only filter, and the summary.
- Explanations keep the `Trap:` split. The print style turns the page light and hides the buttons.

**Files.** New: `js/testbank-export.js`, `tests/testbank-export.test.mjs`. Changed: `js/testbank-view.js` (export panel and the Build/Runs buttons, download), `js/version.js` and `sw.js` (0.49.0 and one new asset).

**Tests (`tests/testbank-export.test.mjs`).** Topic order and numbering; remapped answer after a shuffle; answer found by text; true/false; identification; no-answer item dropped or kept; General topic; one file with the reviewer sections and no outside URL, app name, key or provider; a stem cannot break out of the data script; question data present; immediate flag; version parity and the new cached asset.

**Not in 4.7d.** No Excel export, no CSV, no set splitting, no timer, no score sent back to the app.


## Merge 0.50.0 — week planner + testbank (19 December 2026)

Two builds branched from 0.45.0 and both used the number 0.46.0: the **week planner** (clock-time grid) and the **Testbank** (4.7a to 4.7d, numbered 0.46.0 to 0.49.0). 0.50.0 carries both. Nothing in either feature was rewritten. The Testbank build was the base; the week planner files were laid over it (`week-engine.js`, `week-view.js`, `planner.js`, `planner-view.js`, `calendar.js`, `ics.js`, the week grid CSS, two tests). `sw.js` caches both sets of assets. Version checks in the two testbank tests now expect 0.50.0.

### Week planner: clock times, drag to move (built on its own branch as 0.46.0, shipped in the merge)

The Planner page is now a weekly timetable, like the Edge-style grid the user liked. Logic kept: INTEG first until its end date, class today / yesterday / tomorrow, assessments, weakest subject, reviews first, board date, Sundays off, tick writes to the Tracker.

- [x] **Study windows.** A start and end for each day (default 10:00 to 19:00, Thursday from 08:00, Sunday off), plus lunch (12:00, 60 min), break between blocks (15), stop before a class (30), rest after a class (15), longest block (150), shortest study block (30), and "no studying after my last class".
- [x] **Free time by the clock.** Window minus every class (with the buffer and rest), minus everything after the last class, minus lunch. Real schedule check: Mon and Wed 10-12 and 1-7; Tue 10-12 and 1-4; Thu 8-11:30 and 3:15-4:00; Fri and Sat 10-12 and 1-2:30. About 30 study hours a week.
- [x] **Layout.** Due reviews first (one Reviews block, 30 minutes each, ranked, at most half the day), a study block, the CPALE slice (1 h on days with 3+ free hours), then more study blocks. Study blocks are one subject each. After INTEG ends the whole free day is CPALE.
- [x] **Subject choice.** The longest block in the 3 hours before a class prepares for that class; then a subject that would otherwise go too long untouched (earliest deadline first, so every subject is touched within 6 days); then the usual need ranking.
- [x] **Grid.** Drag a block to another time or day (15-minute steps), pull the bottom edge of an INTEG study block to change its length, press a block for details (day, times, done, lock, topics, Start links, delete). Overlaps with a class or another block are outlined red. Re-plan keeps ticked, locked and your own blocks. Undo (last 10 changes). "+ Add block" for your own study block.
- [x] **Saved in the same places** (INTEG in settings, CPALE in plan), now with start and end times, so the Calendar, the calendar export (timed events) and the Tracker keep working. Review blocks show as "INTEG reviews".
- [x] **Fixes on the way.** Reviews due later in the week are placed on their day and never twice. A moved block keeps its id, and new blocks never reuse it.
- [x] Tests: `tests/week-engine.test.mjs` (30), `tests/week-export.test.mjs` (2). Browser-tested on the real screens at desktop and phone width: plan, drag across days, resize, tick (first review scheduled), lock, re-plan, undo, window change, add block, reviews, calendar.
- [ ] Not included: dragging CPALE or review blocks to a different length, your own CPALE blocks, a real-device touch test, and a Dashboard rewrite (it still reads hours per day, kept in step with your windows).
