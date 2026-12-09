# Handover — what you need to know and do

## 1. What exists
| Piece | Where | Status |
|---|---|---|
| Web app | Vercel project `hiring-copilot` → https://hiring-copilot-nayneessnh6.vercel.app (also `hiring-copilot-seven.vercel.app`) | **live**: deployment `dpl_5aAcBt6mw1LECsQvzVZ1j1aeTU9v`, code commit `5aefa80` (8 Dec 2026: scorecard tidy-up — prepared-by name, two bars, no still-to-probe, no blank last page — and the Profile read with job-change highlighting, `docs/SCORING.md`; before that, 6 Dec 2026: the candidate Scorecard — PDF / image for stakeholders, `docs/SCORECARD.md`; before that, 5 Dec 2026: page name in bold caps, no sample data, one scroller, mandate form with an experience range and no hiring level, aligned Slate calendar; before that, 4 Dec: findings after a call are text only — no manual score, the CV and your words are compared with the JD again; before that, one definition of *Active* on every page — Active = On track + Idle + Overdue, so 13 of 13 — and one forest-green look on every page; on top of CV upload and status change from the mandate page, findings after a call, extra criteria, scrolling period bar, delete everywhere, dashboard panel, paste many tasks, many CVs, fit scores) |
| Database, auth, storage, functions | Supabase project "Hiring Copilot" (`ebwfqgcxxwwselvfxcdc`) | migrations applied (latest: the mandate experience range, 5 Dec 2026; before that screening findings and mandate criteria; before that delete functions, JD delete policy, fit-score tables); 5 edge functions deployed (`backup` is version 2, with the two new tables) |
| Source code | GitHub `Nayneessh/All-Claude-work`, folder `the-slate/`, branch `claude/kind-carson-0izo71` | not merged to `main` |
| Monster Gains | Supabase project `monster-gains`, Vercel project `all-claude-work`, Android code and workflows | **not touched** |

Existing Hiring Copilot data was preserved (backfilled, never dropped); a pre-migration snapshot is kept in schema `backup_pre_slate_20261128`.

## 2. Things only you can do (in priority order)
1. **Merge the branch to `main`** (open a PR when ready). GitHub runs scheduled workflows only from the default branch, so the 8 AM IST health check and CI do not run until then.
2. **Add GitHub variables/secrets** for the health check: variables `APP_URL`, `SUPABASE_URL`, `SUPABASE_PROJECT_REF`; secrets `SUPABASE_ANON_KEY` (publishable key) and, optionally, `VERCEL_TOKEN`, `SUPABASE_ACCESS_TOKEN`, `ALERT_WEBHOOK_URL`. Full list: `docs/ENVIRONMENT.md`.
3. **Set the `ANTHROPIC_API_KEY` secret** on the Supabase edge function `slate-parse` (Dashboard → Edge Functions → Secrets). Until then "describe it in a sentence" uses the built-in rule-based reader (it works; the AI reader understands looser phrasing). The same key also powers the **optional CV double-check** (Settings → Preferences → CV reader, off by default, per device, greyed out until a key exists): it sends a CV's text to the AI service for the three hard fields and discards any answer that does not quote the CV. It is built and unit-tested with mocked answers but has **not been run against a real key** — try it on a few CVs after setting the key (`docs/CV_READING.md`).
4. **Supabase Auth settings** (dashboard-only): enable *leaked password protection*; set *Site URL* and *Redirect URLs* to the production address (and your future domain).
5. **Backups:** the Free plan has **no platform backups**. The app makes its own verified nightly backup, but it lives in the same Supabase project. Either upgrade to Pro, or do a monthly *Settings → Data & security → Download everything*, or enable the optional off-platform workflow (`docs/BACKUP_AND_RECOVERY.md`).
6. **Push reminders:** on each device open Settings → Notifications → *Enable on this device*. On iPhone the app must first be added to the Home Screen.
7. **Decide the repository home** (inside the Android repo as today, or its own repo via `git subtree split`; `docs/MIGRATION_GUIDE.md`) and connect Vercel's Git integration (root directory `the-slate`) so pushes to `main` deploy automatically.

## 3. Decisions I made where the brief was ambiguous (change them if you disagree)
| Topic | Decision |
|---|---|
| "Open 30+ days with no meaningful activity" (Dark Grey) | open ≥ 30 days **and** idle ≥ the inactivity threshold (default 5 days) |
| Colour precedence when several apply | Dark Grey › Maroon (Critical) › Golden (Joined) › Green shade (Offered) › Green (Selected) › Purple (with consultant); the others appear as stripes |
| Mandate state precedence (health) | Closed › On hold › Overdue › Idle › On track. **Active (status) = On track + Idle + Overdue**; Total = Active + On hold + Closed. "Idle" was called "Inactive" until 4 Dec 2026 |
| "Confidential" and "Open for advertisement" | one tick-box, `confidential` |
| Alert severity | follows urgency; one level higher when idle ≥ 2× the threshold |
| Users | single owner: only e-mails in `allowed_emails` can sign up |
| Reminders | web push + in-app bell; **no** e-mail or SMS (needs a provider key) |
| Deleting | **permanent**, with a confirmation that lists what goes and what stays (typed `DELETE` for bigger ones), a *download a copy first* option, every deleted row kept in the audit log, 30-day nightly backups behind it. No recycle bin (ask if you want one) — `docs/DELETE.md` |
| Candidate fit score | calculated **on your device** by fixed rules (no AI service, nothing sent anywhere), explained line by line; it ranks and prepares the screening call, it does not decide — `docs/SCORING.md` |
| Findings after a call | you write only what the candidate said; **no score, verdict or points are typed** (changed 4 Dec 2026). On save the CV and your words are compared with the JD and your extra criteria again (`src/domain/scoring/notes.ts`): what the notes say about a skill, industry, qualification or criterion — has it / partly / does not, read from the sentence — replaces what the CV showed; willingness to relocate is read too; other remarks stay as notes and do not change the number. Stored per candidate **and** mandate |
| Extra criteria | up to the limits in the dialog; each is *must / important / nice* (weights 3 / 2 / 1) and counts for 15 of the 100 **only when you have added any**; matched by words within about five words of each other, like JD skills |
| Dashboard look | the green glass style is a scoped skin (`.dash-skin`): I read your image-only message as a look reference for the dashboards. If you meant something else, say so — it is one class to remove |
| Mandates page charts | the inline chart strip was replaced by the dashboard panel (its charts are in the panel) so the dashboard behaves the same on every page |
| Logo | text placeholder "YOUR LOGO HERE", top right, as instructed — nothing invented |

## 4. Known limits (stated, not hidden)
- Backups of the database share a project with the data (see 2.5). JD/CV **files** are not inside the JSON backup.
- Web push reaches a device only if the browser allows it and (iOS) the app is installed to the Home Screen; the in-app bell and the on-open check cover the rest.
- The daily health check cannot see Vercel *runtime* errors (not in Vercel's public API) — check the Vercel dashboard occasionally.
- A Free Supabase project pauses after ~7 days without traffic; the daily jobs keep it awake.
- The AI reader is unavailable until the key in 2.3 is set.
- The fit score is rule-based: it reads words, not meaning; a skill written in an unusual way can be missed, and a missing skill may just be unwritten. Scanned / photographed CVs and JDs have no text and cannot be scored. It has been tested on invented cases, not on real hiring outcomes (`docs/SCORING.md`).
- Deleted items cannot be undone from the app. Fit scores are derived data and are not in the nightly backup (press *Score now* after a restore). Your findings and criteria are in the backup.
- **Existing scores show as out of date once.** The score engine changed (`fit-1` → `fit-2`: criteria and findings), so scores calculated by the previous release are marked *out of date (\*)* until you press **Score now** on the mandate — one click re-scores everyone with a CV. Nothing is lost.
- **Mandate form (5 Dec 2026).** *Hiring manager level* is no longer asked for (the level at which you hire is in the mandate title) and **Experience required — from / to (years)** was added (also read from "Describe it": "5-10 years", "8+ years"…). The database got two empty columns (`mandates.exp_min`, `exp_max`, migration `20261205000001`); the old `level` column and every value in it stay as they were (and are still shown on a mandate that has one, and in the filter and dashboard chart), editing a mandate no longer blanks it. The fit score now compares CVs with the range typed on the mandate (JD as fallback) and reads seniority from the title — so the score engine is `fit-3` and **scores calculated before this show as out of date once** (press *Score now* on the mandate to recalculate; nothing is recalculated for you).
- **Sample data is gone (5 Dec 2026).** No switch, banner or generator in the app; an empty account just says it is empty. (Unit tests keep `src/domain/dashFixture.ts`; end-to-end tests fill the test account with real records, `e2e/seed.ts`.)
- **One scroller.** Only the page scrolls: the tab bars, tables and the Slate calendar have no up-down scroll bar of their own (a 1 px overflow on the tab bar caused the bar beside *Mandates / Candidates*; the calendar body had one, which also pushed its columns out of line with the header). Tested in `e2e/slate.spec.ts` (*one scroller*, *calendar grid is one aligned grid*).
- Findings and criteria are your judgement and are matched by words: a criterion written in a way the CV does not echo will read as missing, and the report turns that into a question rather than a verdict.
- One throw-away E2E test account (`slate-e2e-temp@…`) exists in Supabase Auth with no data; delete it in Dashboard → Authentication → Users when you no longer need to re-run the E2E suite.

## 5. Rollback
Vercel keeps earlier production deployments: the release before this one (`dpl_EE6mrvEkygN8con6Tbf6LMb3i8xJ`, delete / dashboard panel / many CVs / fit scores — it works unchanged against the current database, which only gained two tables and a function), the one before that (`dpl_7Xr3nZYqBLcU3L1gpdWCrYqP8r8n`, Upload CV / Call / WhatsApp — it works unchanged against the current database, which only gained new functions and tables), the dashboards-less THE SLATE (`dpl_EEvVc6RoMnx1Nvos2sDTCyppRaJb`) and the original Hiring Copilot app (`dpl_6m7xELkmPj6vGqaN7bxBRmd2bpCL`). Vercel → Deployments → ⋯ → *Promote to Production*. Note: promotion moves the project domain; if `hiring-copilot-nayneessnh6.vercel.app` does not follow, assign it to the deployment under Settings → Domains. Database changes are additive; the original columns were never dropped, and the pre-migration snapshot allows a data-level restore.
