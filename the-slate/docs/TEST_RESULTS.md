# Test results — 3 December 2026 (CVs and status from the mandate page · findings after the call · extra criteria from the hiring manager · period bar scrolls · green dashboard look; earlier releases recorded 28 Nov, 1 Dec and 2 Dec)

Recorded from real runs, not estimates. Every command is in `package.json`; each run is repeatable.

# Release of 8 December 2026 — scorecard changes and a stronger CV screening

| Layer | Result |
|---|---|
| Unit + database tests | **461 / 461 passed** (439 before; +22: 6 for the scorecard changes — *PREPARED BY - NAME* in capitals top right, none of the removed bars or lists anywhere, **no blank page for any transcript length from 1 to 90 paragraphs**, no second page when everything fits, a finding that ends with "…" is not an extra page, a nine-line note stays on page 1 — and 16 in the new `profile.test.ts`: a run of short stints is flagged and named, two are a watch-point, one in a long career is not, the same period written twice counts once, no dates is said plainly, the five real fixture CVs read as steady and as the right kind of profile, functional / technical / techno-functional, head / leader / manager / specialist, a thin CV is "tentative", **the score is exactly the parts added up** so none of this moves a number) |
| End-to-end, local build | **49 / 49** — the fit test now also asserts the *Profile read* (Functional head, Steady career, "owns the function", "Technical specialist" for the engineer, on the profile tab too) and, by swapping a CV's stored text for one with six jobs and three short stints for a moment, the red **Frequent job changes** callout with its dates and the "promotions inside one employer" caution; the scorecard test asserts the name, that *Questions covered / Gaps probed / Still to probe* are gone and that no page of the PDF is blank |
| End-to-end, deployed preview | **49 / 49**, bundle `index-qtv-pB6E.js` identical to the local build |
| End-to-end, **production** (`dpl_5aAcBt6mw1LECsQvzVZ1j1aeTU9v`, code commit `5aefa80`) | **49 / 49**; routes 200, all six security headers present; main address pointed at the new deployment by hand |
| Production security smoke | **57 / 57** |
| Found while testing | the *Settings → Download everything* test waits for the export of the **test account**, whose audit log (append-only, so it only grows with every test run) has passed 28,000 rows; the export now takes about 70 s there and tripped the old 60 s limit once — the limit is now 240 s. Your account has a few hundred audit rows, so the export is instant for you |
| Database | **no change** — no migration. The profile read is worked out from the stored CV text when a report opens, so it also appears for candidates already scored; no stored score was touched or marked out of date |
| Your data | nothing changed by the release or the tests. Counts now: 13 mandates (12 Active), 10 candidates, 10 links, 10 CVs, 7 JD files, 7 comments, 152 tasks, 10 scores, 5 findings. The differences from 6 Dec (one more candidate, 53 more tasks, 3 more findings) are your own work on 8 Dec between 07:16 and 11:42 UTC — none carries a test marker. The test account was emptied afterwards |

# Release of 6 December 2026 — the candidate scorecard (one-page PDF / image for stakeholders)

| Layer | Result |
|---|---|
| Unit + database tests | **439 / 439 passed** (423 before; +16 in `src/lib/scorecard/scorecard.test.ts`: what goes on the card and in what order, page 1 never runs past the footer or the margins with a dozen long findings and a long note, a very long word is broken, a 6,000-word transcript loses no word, speaker lines become a conversation, the transcript is cut at its limit and says so, the PDF is well formed — every cross-reference entry points at its object — and is read back by a real PDF reader (pdf.js) as two A4 pages with searchable text) |
| End-to-end, local build | **49 / 49** — one new test, *scorecard: one button on the report makes a one-page PDF and an image…*: it records a finding, opens the scorecard, pastes a note and a 2,500-word transcript, downloads a **real PDF** and a **real PNG** (1654 × 2339), reads the PDF back (page 1 has the name, the score parts, the finding and the note; the last page ends with the last word of the transcript; every word is searchable), checks the note and transcript come back after a reload, that **no finding, score, audit-log row, comment or candidate note changed or contains the transcript**, that **no host other than the app and its own database was contacted**, that the dialog passes the AA contrast audit and fits a phone width, and that an out-of-date score is refused |
| End-to-end, deployed preview | **49 / 49**, bundle `index-CoE8tD6E.js` identical to the local build |
| End-to-end, **production** (`dpl_6UDCkHGmycAaYuM3sgFkYYiarb7D`, code commit `8f00579`) | **49 / 49** on the third full run; routes 200, security headers present; main address pointed at the new deployment by hand. The first full run stopped at the unrelated Slate test *editor: "Move to"…* (the task it adds was not in the *Today* list at that moment; it passes alone, on that run's rerun and in the next two full runs, and nothing in the Slate was touched); the second stopped on the new test's own contrast audit, which measured the *Save as PDF* button while it was still switched off waiting for its data (50 % opacity) — the test now waits for the finished dialog |
| Production security smoke | **57 / 57** |
| Look of the output | checked by rendering the PDF and PNG and reading them as images: header band, ring and bars, the findings cards, chips, note box and transcript pages in the green-and-gold scheme; a transcript page at 150 dpi is crisp |
| File size | a 5-page PDF (page 1 + 4 pages of a 2,500-word transcript) is about 3 MB: page 1 at 200 dpi, transcript pages at 150 dpi |
| Database | **no change** — no migration, nothing stored |
| Your data | nothing of yours was touched by the release or the tests: 13 mandates (12 Active), 9 candidates, 9 links, 9 CVs, 7 JD files (three more than on 5 Dec — your own uploads on 6 Dec 10:23–10:28 UTC: Procurement, Talent Acquisition and the Data-platform PM role), 7 comments, 99 tasks, 9 scores, 2 findings. The test account was emptied afterwards |

# Release of 5 December 2026 — six changes from your list (page name, no sample data, one scroller, mandate form, calendar grid)

| Layer | Result |
|---|---|
| Unit + database tests | **423 / 423 passed** (413 before; +10: the experience range in the engine and the parser, the level now read from the title, and 5 database tests for the new columns — saved, rejected when impossible, an edit without a `level` key leaves the old level alone, privacy) |
| End-to-end, local build | **48 / 48** — 3 new (*page name bold and ALL CAPS on every page*, *one scroller*, *the calendar grid is one aligned grid*), the mandate-creation test now fills and edits the experience range, and the dashboard tests use real seeded records (`e2e/seed.ts`) instead of the removed sample mode |
| End-to-end, deployed preview | **48 / 48**, bundle `index-BZhUnbcb.js` identical to the local build |
| End-to-end, **production** (`dpl_8X8rXUM3VLi3yHrzPHbCxXL3wmTj`, code commit `43c21d0`) | **48 / 48**; routes 200, security headers present; main address pointed at the new deployment by hand |
| Production security smoke | **57 / 57** |
| The scroll-bar test catches the bug | run against the previous production it **fails** on `div.tabs (41 of 42px)` — the tab bar beside *Mandates / Candidates* had 1 px more content than room, which a scrolling box shows as an up-down scroll bar on Windows; on the new build it passes on every page |
| Found while testing | the white label on the green *Selected* band of a mandate card was 3.9 : 1 (below AA 4.5) — hidden until the new seeded data produced a *Selected* mandate; fixed (full-strength text) |
| Database | one additive migration, `20261205000001_mandate_experience_range` (two empty columns, the overview view with the two columns appended, the save function) — applied to production before the app; all 13 mandates keep their `level`; 0 have an experience range yet |
| Your data | nothing changed: 13 mandates (12 Active, 1 On hold — set by you on 4 Dec 10:56 UTC), 9 candidates, 9 links, 9 CVs, 4 JDs, 7 comments, 99 tasks, 9 fit scores, 2 findings. The test account was emptied afterwards |

# Release of 4 December 2026 (second) — findings after a call: no manual score

| Layer | Result |
|---|---|
| Unit + database tests | **413 / 413 passed** (397 before; +16: 11 for the notes reader — negation, "limited / only", "will check", answers under a skill question, relocation, a real long debrief with a "what we told him" section — and the engine tests rewritten for words instead of verdicts) |
| End-to-end, local build | **45 / 45** — the mandate-page test now asserts there is no score or verdict control, that saving shows "Read as: …", and that a remark about the notice period leaves the score unchanged |
| End-to-end, deployed preview | **45 / 45**, bundle `index-DYc-Uuym.js` identical to the local build |
| End-to-end, **production** (`dpl_9FB2svPrp5zZvuRcGNiwKuLRoJbG`, code commit `f119b79`) | **45 / 45**; routes 200, security headers present; main address pointed at the new deployment by hand |
| Production security smoke | **57 / 57** |
| Real-data check | your one recorded finding (a long debrief on a Data Centre engineering candidate) was run through the new reader read-only: it credits only what the candidate is described as having, skips "what we told him", "not probed / not established" and "no data center work at other companies", and reads the relocation line as willing. That candidate's stored score (75, which included the old +6) was **not touched**; it will show as out of date and be recalculated from the words when you press *Score now* |
| Your data | nothing changed: no migration; counts after the release 13 mandates, 9 candidates, 9 links, 9 CVs, 4 JDs, 7 comments, 99 tasks (79 on 3 Dec: your additions), 9 scores, 1 finding (still stored as before) |

# Release of 4 December 2026 — accuracy of the mandate numbers, one look on every page

| Layer | Result |
|---|---|
| Unit + database tests | **397 / 397 passed** (395 before: +2 — the status/health identities and a 13-mandates-all-active case; the filter test gained the Active / On track / Idle partition) |
| End-to-end, local build | **45 / 45** (new: *mandates page: "Active" counts every mandate whose status is Active … each tile opens exactly the list it counts* — compares the page's tiles with the database and each tile with the cards it opens; the dashboard test now also checks Active = database count of status-active mandates = On track + Idle + Overdue) |
| End-to-end, deployed preview | **45 / 45** on the real host, bundle `index-fn_6LHF8.js` identical to the local build |
| End-to-end, **production** (`dpl_5rcyqsKszXPN4QQA2FMwBxH3wxtR`, code commit `0fd147a`) | **45 / 45** on the live address; routes 200, CSP / HSTS / frame / nosniff headers present; the main address had to be pointed at the new deployment by hand (as before) |
| Production security smoke | **57 / 57** (needs the test credentials loaded; 28 run without them) |
| Readability (WCAG AA) | passes on every page in the new green look (menu, dialogs, side panels, calendar, login) |
| Real-data check (read-only) | live account: 13 mandates, all status Active; by calendar days since last activity 11 are 5 days quiet (Idle at the 5-day setting) and 2 are 1 day, none overdue → **Active 13 = On track 2 + Idle 11 + Overdue 0** (before the fix the tile showed only the 2) |
| Found while testing | (1) the *Effort mix* test raced the dashboard's refetch and shared its pie slice with completions left by earlier tests — fixed in the test (waits for the data, forgets earlier completions; the app was right). (2) A test-only subset run fails the readability test because it needs a task on the calendar — run the whole suite |
| Your data | nothing was changed or removed by this release (code only, no migration; tests use the separate test account, emptied afterwards). Counts at the end (4 Dec 2026): 13 mandates, 9 candidates with 9 mandate links and 9 CVs, 4 JDs, 7 comments, 79 tasks, 4 companies, 3 agencies, 1 SOP, 9 fit scores. The rise in candidates, JDs and comments versus the 3 Dec baseline (7 / 2 / 6) is your own additions |

## Verdict
| Layer | Result |
|---|---|
| Unit + database tests | **395 / 395 passed** (24 files) — 379 before this release, 16 added: 13 for the score engine (extra criteria and their weight, your findings — confirmed / partly / not —, the ±15 limit, stable question keys, determinism), 3 database tests (findings, criteria and their audit trail: owner-only, consistent kinds and verdicts, the criteria function, delete cascade). The backup → restore round trip now also carries a finding and a criterion |
| End-to-end, local build (against the production database, test account) | **44 / 44 passed** — 2 new: *mandate page: upload CVs right there … record what you found on the call*, and *dashboard: the period bar is part of the page* (also checks the green skin) |
| End-to-end, deployed preview (Vercel, `dpl_4okBhotFMfTMztiCuiqj9V8X2Tf4`) | **44 / 44 passed** on the real host, byte-identical bundle (`index-Bkqix3L7.js`) to the one that was then promoted |
| End-to-end, **production URL** (`dpl_Dn96gPfQrBGwfjXVZfwei43AkJjW`, commit `ab6b82b`) | **44 / 44 passed** — the whole suite on the live address (test account only). A first run failed once on a race in the *test* (the "Saved" message shows a few milliseconds before the answer box closes on a slower network); the test now waits for the box to close, nothing in the app changed |
| Production security smoke (anonymous + a different signed-in user) | **57 / 57 passed** (53 before; the two new tables add four) |
| Readability audit (WCAG AA, 4.5 : 1) | passes on every page, including the green dashboards, the answer boxes, the criteria dialog and the status dialog. It found one real problem: grey muted text on the green dashboard was 4.2 : 1 — fixed (now above 5 : 1) |
| Privacy of scoring | unchanged: the end-to-end test records every network host during upload and scoring and fails if anything other than the app and its own database is contacted. Findings and criteria are typed by you and stored in your database only |
| Mobile (Pixel 7) | Slate, Mandates, the mandate page (very long names, the new *Update status* column, Upload CVs, criteria) and the candidate profile stay inside the screen. It found one real problem: a screen-reader-only label inside the scrolling candidate table pushed the page 4 px sideways — fixed (the table's wrapper now clips it) |
| Backup | the `backup` edge function was redeployed (version 2) with the two new tables; a manual run on production returned **ok, verified, 25 tables, checksum matched** |
| **Your data, before vs after this release** | **nothing of yours was changed or removed.** The test account was emptied afterwards. Counts for your real account at the end of the release (3 Dec 16:15 UTC): 13 mandates, 7 candidates with 7 mandate links and 7 CVs, 2 JDs, 6 comments, 79 tasks, 74 completions, 4 companies, 3 agencies, 1 SOP, 50 list options, 7 stored fit scores, 0 findings, 0 criteria. These are **higher than the 2 Dec baseline (6 candidates, 1 JD, 70 tasks, 66 completions, 0 scores) because you kept working**: the extra rows are Jason Rezie Pinto's CV (09:50 UTC), a new JD, 9 tasks and their completions — all created before my first test run that day (14:25 UTC), and the scores were calculated by the previous release when you uploaded them |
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
| **Production (this release: CVs & status from the mandate, findings, extra criteria, green dashboards)** | `dpl_Dn96gPfQrBGwfjXVZfwei43AkJjW` (commit `ab6b82b`) | built from the commit that passed 44/44 on the preview; served bundle `index-Bkqix3L7.js` identical to the local build and to the preview; routes 200, CSP / HSTS / frame / nosniff / referrer / permissions headers present; isolation 57/57; 44/44 on the live address |
| Previous production (delete, dashboard panel, many tasks / CVs, fit score) | `dpl_EE6mrvEkygN8con6Tbf6LMb3i8xJ` (commit `8a20f68`) | kept for rollback — it runs unchanged against the current database (this release only added tables and a function) |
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

## 1d. This release (3 Dec 2026) — production `dpl_Dn96gPfQrBGwfjXVZfwei43AkJjW` — what the new tests cover, and what they found
- **Mandate page** — E2E: Upload CVs from the mandate (one file → form with the mandate already chosen and the CV filed against it; several files → the queue with the mandate preset), the address stays on the mandate page, *Update status* on a row (a reason is required to reject, history records it, the table refreshes in place), the form's *Have the CV?* fills empty fields only, the candidate is on the mandate with a fit percentage.
- **Extra criteria** — `scoring.test.ts` + E2E: a met criterion keeps the score; a missing must-have lowers it and says so in the reasons, the questions and the probes; a nice-to-have costs less and never asks a question; the part exists only when there are criteria and the parts still add up to 100; alternatives, plurals and the built-in skill list are understood; blanks and meaningless text are ignored. In the browser: saving criteria in the dialog re-scores everyone with a CV and the candidate who lacks the must-have drops.
- **Findings** — `scoring.test.ts`, `fit.test.ts` + E2E: confirming a gap raises the score, closes it in the lists, and keeps the question so the answer can be edited; *partly* is worth half; *does not have it* changes nothing for a gap the CV already lacked, and lowers the score for a skill the CV only claimed; a general finding moves the score by its size within ±15 overall; a finding cannot lift a clearly different line of work above the cap; every question and probe has a stable key; the result is deterministic and the screening sheet carries findings and criteria. Database: owner-only, one per question, kinds and verdicts kept consistent, deleted with the candidate and with the mandate; criteria saved as a whole list, validated, private, removed with the mandate; both are audited (unlike the derived scores). In the browser: a recorded finding raises the score and the report says by how much, a notice-period finding moves it a few points, removing a finding takes its effect away, and the findings show on the profile.
  - *Found by the tests (all fixed):* the question cap was 12 instead of 10; probe topics for gaps carried the date and so changed between runs; a criterion such as "raising debt from banks" did not match "raised INR 650 crore of debt from 11 banks" until criteria were matched within a five-word window; findings were labelled by their internal key ("Your call: middle east expansion") instead of the question's name.
- **Dashboards** — the period bar is no longer sticky or fixed (it scrolls away with the charts; checked by scrolling), the green skin applies on the page, the slide-in panel and The Slate's dashboard, and muted text is readable on it.
- **Test-only fixes:** the two new tests share a database with the fit test, so they use their own candidate names and e-mails (the duplicate warning rightly fired); the *SAMPLE* label now exists twice (header pill and note), so the locator is specific; the saved-box race above.
