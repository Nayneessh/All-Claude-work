# Test results — 2 December 2026 (Delete everywhere · dashboard panel · many tasks / many CVs at once · candidate fit scores; earlier releases recorded 28 Nov and 1 Dec)

Recorded from real runs, not estimates. Every command is in `package.json`; each run is repeatable.

## Verdict
| Layer | Result |
|---|---|
| Unit + database tests | **379 / 379 passed** (24 files) — 318 before this release, 61 added: 23 for pasting a task list, 23 for the fit-score engine, 6 database tests for the new score tables, 9 delete tests (what is removed, what stays, files returned, other users blocked) |
| End-to-end, local build (against the production database, test account) | **42 / 42 passed** — 8 new: five *delete* tests (candidate, one link / CV / comment, mandate with and without its candidates, task / agency / company, bulk select), *several CVs at once*, *fit: a CV is scored…*, the extended mobile test |
| End-to-end, deployed preview (Vercel) | **42 / 42 passed** on the real host, the same commit that was then promoted |
| End-to-end, **production URL** (`dpl_EE6mrvEkygN8con6Tbf6LMb3i8xJ`, commit `8a20f68`) | **42 / 42 passed** — the whole suite, run on the live address (test account only) |
| Production security smoke (anonymous + a different signed-in user) | **53 / 53 passed** (47 before; the three new tables add six) |
| Readability audit (WCAG AA, 4.5 : 1) | passes on every page and now also on select mode, the bulk-delete dialog, the many-CVs queue, a mandate with fit scores, the fit report and the mandate-delete dialog |
| Privacy of scoring | an end-to-end test records **every network host** during a CV / JD upload and scoring and fails if any host other than the app and its own database is contacted (Vercel's preview-only toolbar is the one tolerated exception; it is never loaded on the production address) |
| Mobile (Pixel 7) | Slate, Mandates, Talent Pool (with very long names), the many-CVs dialog and the delete dialog stay inside the screen |
| **Your data, before vs after this release** | **identical** for your real accounts (read-only query before the first migration and after the release): 13 mandates, 6 candidates and their 6 mandate links, 6 CV files, 1 JD, 6 comments, 70 tasks, 66 completions, 4 companies, 3 agencies, 1 SOP, 50 list options; fit scores 0 (none yet — they appear when you upload a JD and CVs). The E2E test account was emptied afterwards |
| Earlier results (backup, restore round trip, daily health check) | unchanged — see the sections below |

## 1. Unit and database tests — `npm test`
Run against a real Postgres engine (PGlite) with the actual migration files, with two users (A and B) to prove isolation.

| File | Tests | Covers |
|---|---|---|
| `supabase/tests/rpc.test.ts` | 38 | atomic save of mandates/candidates, stage changes and reasons, search, funnel, activity summary, task done/reopen/move, other users blocked from every RPC |
| `supabase/tests/migrations.test.ts` | 20 | migrations replay on an empty DB; legacy data preserved by backfill; constraints; append-only history; RLS on every table (user B sees 0 rows, cannot update/delete); `updated_at` not disturbed by the backfill |
| `supabase/tests/ops.test.ts` | 9 | backup → restore round trip, health check (healthy / unreachable / stale backup / stopped job / site down / failed deployment; read-only; report leaks no business data) |
| `supabase/tests/notify.test.ts` | 8 | reminder selection, de-duplication across push + in-app, errors surfaced (regression for a swallowed-error bug) |
| `supabase/tests/parse-validate.test.ts` | 6 | AI answers are discarded unless they quote evidence from the user's text; enums and types enforced |
| `src/domain/nl.test.ts` | 27 | natural-language mandate/candidate reader: understood vs inferred vs missing; accents and digits in names; nothing invented |
| `src/domain/analytics.test.ts` | 13 | dashboard maths (funnel, aging, rejection/drop split, timelines) |
| `src/domain/mandateClock.test.ts` | 12 | 30-day clock, inactivity thresholds, state and colour-band precedence |
| `src/domain/recurrence.test.ts`, `quickTask.test.ts` | 7 + 7 | Once / daily / Mon–Fri / custom; quick-add text parsing |
| `src/domain/mandateFilters.test.ts`, `calendar.test.ts` | 6 + 6 | filters and sort; calendar placement, drag and resize maths (estimate vs actual kept separate) |

## 1b. Dashboard release (29 Nov 2026) — what the new tests cover
- `src/ui/viz/scale.test.ts` (18): axis ticks (whole numbers for counts), compact numbers, donut geometry, **treemap tiles exactly cover the area and never overlap**, colour mixing and readable ink.
- `src/domain/dash.test.ts` (39): period windows and buckets, previous-period comparison (no percentage when there is nothing to compare), cross-filtering of mandates **and** their candidates/events, event streams, time to fill, location/source/level statistics with spelling merged, the "ever reached" funnel, the biggest-leak rule, every finding rule with its minimum sample size, and consistency of the sample dataset (no future dates, counters equal rows, funnel never grows).
- `src/domain/slateStats.test.ts` (5): productivity trend, previous-period comparison, difficulty mix, moved occurrences.
- E2E (5 new): real-data charts and counts equal the database; table view; click-to-focus chips; hover tooltip, legend toggle, ← → / Esc keyboard scrubbing, period selector; sample preview labelled and **never changes the database counts**; Mandates strip filters the list; Slate trends; phone layout has no horizontal scroll (this caught and fixed a real first-paint overflow).
- **Readability audit** (`e2e/slate.spec.ts` → *readability*, `scripts/audit/contrast.mjs`): every visible text vs its real backdrop, on every page, the menu and a dialog, with real records present — minimum 4.5 : 1 (3 : 1 large text). It found and fixed: labels on treemap tiles, a ghost button directly on the page, and the notification badge (3.4 : 1). Re-run after each page-colour change (coral → ivory/green → blue-green/gold): 0 findings. The auditor now judges the worst colour stop of a gradient page, and a planted dim-gold text on the greenest corner is correctly flagged (2.99 : 1).
- **Hover coverage** (2 E2E tests + 4 unit tests): every data-bearing mark on both dashboard tabs shows a tooltip with content on hover alone (no clicks), tooltips carry the real numbers (period dates, stacked-segment highlight, sparkline period), the hover never triggers an action, and every finding carries evidence.
- Visual review: both tabs, the Mandates strip, the Slate block and the phone layout were rendered and inspected; defects found that way (page overflow, overlapping axis labels, fractional ticks on counts, truncated labels, empty sample funnel) were fixed before release.

## 2. End-to-end (Playwright, Chromium; desktop + phone-sized profile)
22 tests (17 original + 5 for the dashboards, see 1b), identical on local and preview: shell and six menu items; "YOUR LOGO HERE" placeholder; mandate creation with every field, consultant and JD upload; opening a card straight after searching (**regression test** for a race found during deployment — fails without the fix, passes with it); JD replace with history kept and `.exe` refused; natural-language mandate (nothing saved before confirmation; inferred values flagged; missing info highlighted); candidate form, natural-language entry, duplicate warning, partial-text search and filters; lifecycle (reject needs a reason, drop is a separate classification, history append-only); dashboard numbers on both tabs; quick-add, tick/strike, sub-tasks with progress, reopen; detailed task with custom recurrence, reminder, follow-up, difficulty, duration; calendar drag (moves) and resize (stores real duration, **keeps the estimate**); moving one occurrence of a recurring task leaves the series alone; SOP autosave and reload; settings persistence, a new "source" appears in the candidate form, export downloads; no horizontal overflow on a narrow screen.
All data written by the tests is in one throw-away account and is removed after each run (`scripts/e2e-cleanup.mjs`).

## 3. Security smoke on production — `scripts/smoke/prod-isolation.mjs`
47 checks: anonymous callers cannot read any of 21 tables/views, cannot call write RPCs, cannot reach internal functions or secrets; a different signed-in user sees **none of anyone else's rows** (including `audit_log`, `push_config`, `allowed_emails`).
*Note:* an earlier version of this script assumed the test account is empty and reported one false failure (the account's own audit entries). Verified directly: 2,171 rows visible, 0 belonging to anyone else; the script now asserts exactly that.

### 3b. A test fragility found and fixed during the Total / Active release (not an app defect)
The "hovering shows exact values" test moved the mouse to fixed screen coordinates on the trend chart. When the test account held data (earlier failed runs had left four mandates), a *What stands out* finding card appeared and pushed the chart below the fold, so the hover missed and no tooltip showed. Real users scroll to a chart before hovering, so the test now scrolls to it and lets the scroll settle first (scrolling hides a tooltip by design). Verified under the exact failing condition (data present) and again from a clean account (25/25).

### 3c. Found and fixed during the Slate release (all by the new tests)
- **Dragging a task to another day never saved** (pointer capture lost when the event re-mounted in the next column) — reproduced in a browser, fixed, covered by a test that drags across days and checks the database.
- **The calendar's date header covered the All-day row** (sticky inside a clipped box) — fixed.
- **After a successful *Move*, the editor stayed open** (my own bug: `run()` closes the panel only on a truthy result) — caught by the new editor test, fixed.
- **Completed task rows were 3.4:1 contrast** (grey title plus 72% opacity) — caught by the readability audit, now ≈6–7:1.
- Test-only: month view folds a busy day to 3 chips, so the tick test uses an early-morning task; the resize test scrolls its target into view.

### 3d. Found and fixed during the Talent release
- **CV reader — first-run accuracy 21 / 28 CVs fully right (75%)**; the 7 misses (a place name read as the company, the next job's title picked up, brackets left over, a prose sentence read as the location, a landline preferred over the mobile, a name lost when contacts share its line, a name rebuilt from an email left lowercase) were each fixed at the root and pinned by tests. See `docs/TALENT.md` for what to expect on real CVs.
- **The mandate dropdown opened by itself and covered the Candidate name field** (it opened on focus and the form focuses its first field) — now opens on click or typing.
- **The Talent header overflowed a 390 px phone by 117 px** with the third button — caught by the narrow-screen test; the buttons now wrap.
- A dashboard test compared the "Candidates" tile with *all* candidates; the tile counts people **in a mandate's pipeline**, and a CV candidate may have none yet — the test now counts what the tile is defined to count.

## 4. Health check warnings (honest reading)
- *Workflow runs: none yet* — the GitHub workflows run only after the branch is merged to `main`.
- *Backup job (nightly)* — **resolved**: it has since run on its own at 02:00 IST and the health check now reports it as succeeded, with a verified backup (observed 30 Nov 2026).
- *AI parser: no `ANTHROPIC_API_KEY`* — the rule-based reader is active until you set the key.

## 5. Deployments verified
| | ID | Result |
|---|---|---|
| Preview of this release | `dpl_7KFMyCpAPTa6AG4jK2Hup2uBe6Wi` | 22/22 E2E |
| **Production (Upload CV, second contacts, Call / WhatsApp)** | `dpl_7Xr3nZYqBLcU3L1gpdWCrYqP8r8n` (commit `245ef92`) | built from the commit that passed 34/34 on the preview; served bundle `index-DXatwawz.js` identical to the local build; PDF worker + engine served with the right type, CSP unchanged; routes 200; health ✅ (all systems OK); isolation 47/47; **full 34/34 on the production URL**; user data counts identical; migration `20261201000001` applied first (advisor-safe: anon still cannot call the two functions) |
| Previous production (calendar ticks & date moves, task-first Slate page, hover names) | `dpl_Dpm1kjQeZPYufepV66r4St7h7Ha8` (commit `04ed607`) | kept for rollback — it was: built from the commit that passed 31/31 on the preview; served bundle `index-BnefB1dm.js` identical to the local build; routes 200, security headers present; health ✅ (all systems OK); isolation 47/47; **full 31/31 on the production URL**; user data row counts unchanged |
| Previous production (Total / Active mandates tiles) | `dpl_HzFWcJHYMDvWxDxxDdmQszfac5D4` (commit `1d34cee`) | kept for rollback — it was: built from the commit that passed 25/25 on the preview (clean data); served bundle `index-BvZbSRmP.js` identical to the local build; routes 200, security headers present; health ✅ (nightly backup job has now run on its own: succeeded); isolation 47/47; production E2E subset (shell, hover ×3, sample preview, readability audit, phone ×2) 8/8; sample data reconciles on the live site: Total 26 = Active 5 + 1 inactive + 2 on hold + 8 overdue + 10 closed |
| Previous production (hover tooltips release) | `dpl_C5kvSdkmD7r316xLh3k38n9j4cQJ` (commit `d588c61`) | kept for rollback |
| Previous production (blue-green page) | `dpl_E4tmVtaqzB3j7zVsAExSb9gwWko1` (commit `20aa51c`) | kept for rollback |
| Previous production (ivory page) | `dpl_AM8vdQ7KmnfnMdptdd42Ngyistay` (commit `2704e03`) | kept for rollback |
| Previous production (coral page, one release) | `dpl_EEDfYYUdo1NnxdQm3kzWYnYW2n5b` (commit `700a911`) | kept for rollback |
| Previous production (dashboards release) | `dpl_2gXuMkCpSn1MR2N9vtDX9AvTsA9D` (commit `9c72b1f`) | built from the commit that passed 22/22 on preview; routes 200, headers present, health check ✅, isolation 47/47, smoke 5/5 |
| Previous production | `dpl_EEvVc6RoMnx1Nvos2sDTCyppRaJb` (commit `60357e7`) | kept for rollback |
| Previous production (rollback) | `dpl_6m7xELkmPj6vGqaN7bxBRmd2bpCL` | kept |

## 6. Not tested (cannot be from here) — please check yourself
- Push notifications reaching a real phone/desktop (needs your device's permission); the delivery path and de-duplication are tested, the final hop is not.
- AI reader with a real key.
- Sign-in by e-mail link and password reset e-mails (needs your inbox and the Auth redirect URLs).
- Safari/Firefox and real iPhone/Android hardware (tests ran in Chromium with a phone-sized profile).
- GitHub scheduled workflows and the nightly backup job's first run (both start after merge / overnight).
- Load with many thousands of rows (search and lists are indexed and paged, but not load-tested).

## 1c. This release (2 Dec 2026) — production `dpl_EE6mrvEkygN8con6Tbf6LMb3i8xJ` — what the new tests cover, and what they found
- **Delete** — `supabase/tests/rpc.test.ts` ("delete: …", 9): the preview counts are the real numbers; deleting a candidate removes links, history, CVs, comments, steps, reminders and activity and returns the file paths to remove, others untouched; a mandate keeps its candidates unless asked, deletes the exclusive ones only, removes JD records and an empty company; unlinking, document and task and agency deletes; every function refuses another user's record and anonymous callers. E2E (5): typed confirmation, cancel changes nothing, the CV / JD **file really leaves storage**, bulk select deletes only the ticked ones.
  - *Found by the tests:* the `jds` storage bucket had **no delete policy**, so a JD file could never be removed (the old "delete the files in the dashboard" item). Fixed by `20261202000002_jds_delete_own.sql`, applied to production before the E2E ran.
- **Dashboard panel** — E2E: the page itself has no charts; the button / edge tab opens a panel anchored right at about half width, stretches edge to edge and back (width remembered), has its own tabs without touching the address, each page gets its own dashboard, Settings has none, following a link leaves it behind.
- **Many tasks** — `taskList.test.ts` (23) + E2E: bullets and numbers removed, headings and bare dashes skipped, times and dates understood, Enter adds all in one request, Shift+Enter is a new line.
- **Many CVs** — E2E uploads six files at once (PDF, Word, old .doc, a scan, a text file, a duplicate of another): fields read, the unreadable and wrong-type files explained, a CV matching someone already in the pool or another CV in the batch is held back until you decide, Save per card and Save all, the CV really stored with each.
- **Fit scores** — `scoring.test.ts` (23): a strong, a good, a partial and two unrelated CVs rank in that order and land in the right bands; years from overlapping dates, gaps, short stints; levels ("Assistant Vice President" is not "Vice President"); city markets; money; exactly five reasons; approach, questions and probes specific to the CV; low confidence on thin input; deterministic. `fit.test.ts` (6): owner-only, guard triggers, cascade on delete, no CV text in the audit log. E2E: four real CVs scored on upload and ranked 98 / 74 / 48 / 5 %, the report, the JD replaced → everyone re-scored and the ranking turns over, a changed detail marks the score out of date and one click fixes it, no third-party host contacted.
  - *Found by the tests (all fixed):* a CV from a different line of work still collected full marks for years and seniority (a CFO scored 41 % for a backend job) — years and seniority now count only when the work is of the same kind and an unrelated line of work is capped at 30; "18+ years … at least 5 years as CFO" was read as 5 years (a bullet dash was taken for a range); generic phrases from a JD were reported as skills; the mandate page briefly showed the wrong fit state while loading; **phone layout**: cards widened the page by 30–250 px when names were long; the SOP header and the Slate header pushed buttons off the screen; the mandate's candidates table (wide, no-wrap cells) made the whole page zoom out on a phone and pushed side panels half off the screen; a long e-mail address overflowed the profile. Fixed (long names wrap, side panels never exceed the screen, the candidates table keeps only Candidate · Fit · Stage · Status on a phone) and the mobile test now opens a mandate with a candidate, and a candidate, both with very long names, plus the new dialogs; a new `aria-label` on the comment *Delete* button clashed with an older test's loose label match.
  - *Test-only fixes:* end-to-end tests now wait for the new page before clicking (a click on the old page's button during a slow load is rightly dismissed by the page change) and for dialogs' fade-in and button colour transitions before the contrast audit.
- **Honest limits of the score** are in `docs/SCORING.md`: it ranks and prepares the call; it has not been validated against real hiring outcomes.
