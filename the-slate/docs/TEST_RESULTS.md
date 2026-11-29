# Test results — 29 November 2026 (dashboards release; first recorded 28 November)

Recorded from real runs, not estimates. Every command is in `package.json`; each run is repeatable.

## Verdict
| Layer | Result |
|---|---|
| Unit + database tests | **224 / 224 passed** (15 files) — 159 before the dashboard work, 65 added |
| End-to-end, local build | **25 / 25 passed** (incl. the readability audit and the hover-everything tests) |
| End-to-end, deployed preview (Vercel) | **22 / 22 passed** |
| End-to-end, **production URL** (after release) | smoke: shell, sample-preview dashboard, phone layout — **5 / 5 passed** (full 22/22 ran on the identical preview build) |
| Production security smoke (anonymous + a different signed-in user) | **47 / 47 passed** (re-run after the release) |
| Daily health check against production | **OK** — 10 passed, 3 warnings (explained below), 0 failed, 4 skipped (secrets not configured) |
| Backup: create → re-download → checksum → counts | **ok, verified**; the scheduled nightly job also ran on its own at 02:00 IST on 29 Nov |
| Restore round trip (backup a populated DB → restore into an empty one → compare) | **passed** (automated) |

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

## 4. Health check warnings (honest reading)
- *Workflow runs: none yet* — the GitHub workflows run only after the branch is merged to `main`.
- *Backup job (nightly): never run* — the nightly job was created today; its first scheduled run is 02:00 IST. The backup itself was run and verified manually. **Check this line in tomorrow's 8 AM report.**
- *AI parser: no `ANTHROPIC_API_KEY`* — the rule-based reader is active until you set the key.

## 5. Deployments verified
| | ID | Result |
|---|---|---|
| Preview of this release | `dpl_7KFMyCpAPTa6AG4jK2Hup2uBe6Wi` | 22/22 E2E |
| **Production (hover tooltips release)** | `dpl_C5kvSdkmD7r316xLh3k38n9j4cQJ` (commit `d588c61`) | built from the commit that passed 25/25 on preview; health ✅, smoke + hover tests 7/7 on the production URL, isolation 47/47, contrast audit 0 findings |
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
