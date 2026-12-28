# THE SLATE

Executive recruitment management and personal productivity command centre. One person, one place: mandates, candidates, daily tasks, calendar, SOP.

**Stack:** Vite + React + TypeScript (static front-end) · Supabase (Auth, Postgres with Row Level Security, Storage, Edge Functions, cron) · Vercel (hosting; any static host works).

| Menu | What it does |
|---|---|
| **Dashboard** | (also available as a slide-in **panel from the right on every other page except Settings**) Mandates and Candidates tabs, switching in place. Interactive charts (donuts, ranked and stacked bars, trend lines, location treemap, funnel, calendar heatmap) with up/down arrows against the previous period, click-to-focus, plain-English findings, critical attention and the joining tracker. All figures come from the database. See `docs/DASHBOARDS.md`. |
| **Mandates** | 15-field form, external consultants, JD upload (PDF/Word, versioned), "describe it in a sentence" entry, 30-day clock, inactivity alerts, colour bands, filters. Candidates on a mandate are **ranked by fit with its job description** (percentage, top 5 reasons, approach, screening questions) — `docs/SCORING.md`. **Upload CVs straight from the mandate** (the mandate is carried through), **update a candidate's status in the table**, and **"What else to look for"** — extra criteria from the hiring manager that feed the score. **Delete** (single or many) with a clear "what goes / what stays" — `docs/DELETE.md`. |
| **Talent Pool** | **Upload CV** at the top (PDF / Word read on your device → name, phone, email, company, designation, location pre-filled for review), instant search (also by any phone number, in any formatting), candidate form with an **optional second phone and email**, **Call / WhatsApp / SMS / Email** buttons on the profile, "describe it in a sentence" entry, lifecycle with separate rejection vs drop reasons, append-only history. **Upload many CVs at once** into a review queue — scroll, check, Save (duplicates held back). A **Fit & screening** tab per mandate with a **Profile read** (functional / technical / techno-functional, specialist / manager / leader / head, and frequent job changes highlighted) where you **record what the candidate told you** against each gap and the score moves, and a **Scorecard (PDF / image)** button that turns the score, the bars, what you probed and found, your note and the pasted call transcript into a one-page PDF or image to send to stakeholders. Select-and-delete. |
| **The Slate** | Opens on your tasks. Quick-add and detailed tasks, recurrence, reminders + follow-up, sub-tasks, list and calendar (tick any task done right on the calendar; drag to another day or time to move it; resize to log real duration; a **Move to** date in the editor), and a productivity dashboard that slides in from the right when you ask for it. **Paste a list** to add many tasks at once. |
| **SOP** | Autosaving editor. |
| **Settings** | Preferences, configurable lists (sources, rejection/drop reasons, levels…), agencies, push notifications, backups, audit log, full export. |

## Quick start
```bash
cd the-slate
npm ci
cp .env.example .env.local        # fill in VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev                        # http://localhost:5173
```

## Commands
| Command | Purpose |
|---|---|
| `npm run build` | type-check + production build into `dist/` (always run before pushing) |
| `npm test` | unit + database tests (real Postgres via PGlite, no network needed) |
| `npm run test:e2e` | Playwright against `vite preview` (needs the E2E credentials in `docs/ENVIRONMENT.md`); set `E2E_BASE_URL` to test a deployed URL |
| `npm run health` | the same read-only health check the 8 AM IST job runs |

## Where to read next
| Document | Contents |
|---|---|
| `docs/HANDOVER.md` | **Start here.** What is live, what you must do, assumptions made, known limits |
| `docs/DASHBOARDS.md` | what every chart shows, how up/down is calculated, the rules behind the findings |
| `docs/SLATE.md` | how The Slate screen works: ticking tasks, changing dates, the slide-in dashboard |
| `docs/TALENT.md` | second contacts, Upload CV(s) (what it reads and how well), the many-CV review queue, Call / WhatsApp, number search |
| `docs/CV_READING.md` | how the current company, designation and location are found on a CV, what the amber marks mean, the optional AI double-check |
| `docs/KEYWORDS_AND_DAY_MODE.md` | the suggested search keywords on a mandate (Boolean string, avoid list) and the day / night theme |
| `docs/SCORING.md` | the candidate fit score: how it is made, what it reads, extra criteria from the hiring manager, your findings after a call, what it cannot do, privacy |
| `docs/LISTS.md` | searching, filtering and sorting on every list: where each control is, what it offers, the rules (blanks last, defaults unchanged), the Talent Pool note |
| `docs/MEMBERS.md` | limited-access profiles such as SUBJECT_01: what they can and cannot do, how they sign in, how to add, reset and remove one, the choices made |
| `docs/AI.md` | the AI reader (JD diagnosis, CV-versus-JD deep read, call preparation): how its answers are checked, how to switch it on for free, limits, privacy, acceptance test |
| `docs/CHAT.md` | the assistant (bottom right of every page): instant answers, the dashboard, search strategy, interview prep, tasks added from chat, notes and pipeline moves with Confirm, what the free AI sees, how to switch it on, limits |
| `docs/SCORECARD.md` | the one-page PDF / image scorecard for stakeholders: what is on it, the transcript, what is stored (nothing), limits |
| `docs/DELETE.md` | deleting anything: what goes, what stays, how to recover |
| `docs/ARCHITECTURE.md` | how it is built and why |
| `docs/ENVIRONMENT.md` | every environment variable, secret and where it lives |
| `docs/BACKUP_AND_RECOVERY.md` | backup layers and restore procedures |
| `docs/MIGRATION_GUIDE.md` | moving to your own server and domain |
| `docs/MONITORING.md` | the daily 8 AM IST health check |
| `docs/SECURITY.md` | security model and known gaps |
| `docs/TEST_RESULTS.md` | what was tested and the recorded results |
| `docs/AUDIT.md` | the state of the original Hiring Copilot app before this work |

## Repository layout
```
src/            front-end (features/, domain/ = pure logic, data/ = all Supabase access, ui/, lib/)
supabase/       migrations/ (plain SQL), hosted/ (Supabase-only SQL), functions/ (edge), tests/ (DB tests)
e2e/            Playwright tests
scripts/        health check, restore tool, smoke tests, build helpers
docs/           documentation
```
Other repository folders (Android app, its workflows) belong to a different project and are not touched by THE SLATE.
