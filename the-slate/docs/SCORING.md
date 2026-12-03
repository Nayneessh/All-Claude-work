# Candidate fit score — CV against the job description

For every CV attached to a candidate on a mandate that has a **job description**, THE SLATE calculates a **fit score out of 100** (shown as a percentage), the **top 5 reasons**, a **suggested approach**, **questions to ask when you screen**, and **what to probe** because it is missing or unclear in the CV. Candidates on a mandate are **ranked** by the percentage.

## Where you see it
- **Mandate page → Candidates**: a *Fit* column with the percentage (green ≥ 80 strong · gold ≥ 65 good · amber ≥ 50 possible · red below), candidates ranked #1, #2 … (*Show in the order added* switches it off). Click a percentage for the full report in a side panel.
- **Candidate profile → Fit & screening**: one report per mandate they are on.
- **Bulk CV upload**: pick a mandate for the batch and each saved card shows its percentage.
- It happens **automatically**: when a CV is saved against a mandate that has a JD; when a candidate is added to such a mandate; when a JD is uploaded or replaced (everyone with a CV is re-scored). If anything is not scored yet, the mandate page offers **Score now**.

## How the 100 is made up
| Part | Points | What is compared |
|---|---|---|
| Skills & knowledge | 40 | Everything the JD asks for (a built-in list of about 120 groups of professional skills, tools and subjects — roughly 900 wordings — plus "experience in …" phrases and acronyms read from the JD itself) against the CV. Requirements and responsibilities weigh more than "preferred"; repeated mentions weigh more; "leadership"-type words weigh less because every CV says them |
| Kind of role | 15 | Is the current title in the same line of work (finance, HR, operations, supply chain, sales, marketing, technology, legal, …) as the mandate? Same function earlier in the career counts partly |
| Years of experience | 15 | Years the JD asks for against the CV's total (jobs' date ranges, overlaps counted once, or the CV's own statement). Too few lowers it; far too many is flagged as over-qualified |
| Seniority | 10 | The level in the title (trainee … C-suite) against the level of the role |
| Industry | 10 | Sectors the JD mentions (FMCG, banking, pharma …) against the CV |
| Qualifications | 5 | Degrees / certifications the JD asks for (MBA, CA, CFA, PMP …) |
| Location | 5 | Same job market (Thane = Mumbai, Gurgaon = Delhi NCR …); otherwise depends on willingness to relocate. Remote roles ignore it |
| Your extra criteria | 15 | Only when you have added some on the mandate (see below). Each is searched for in the CV and weighs by how much it matters to you: must-have ×3, important ×2, nice to have ×1. With no criteria this part does not exist and the others keep their 100 |

A part the JD or CV cannot speak to (no years stated, no qualification named, no extra criteria) is **left out and the rest share the 100** (adding criteria therefore makes every other part count a little less, in proportion) — so a thin JD is not punished or flattered; the report says "not assessed". Years and seniority only count for something when the work is of the same kind (22 years as a CFO say nothing about a backend engineer), and a clearly different line of work is capped at 30.

## Your extra criteria — what the hiring manager told you
A job description is rarely the whole brief. On the **mandate page → "What else to look for"** you can add anything beyond the JD ("Middle East or GCC market experience", "has raised debt from banks", "SAP S/4HANA"), each marked **Must have**, **Important** or **Nice to have**. Saving re-scores every candidate on the mandate that has a CV.
- Each criterion is read as a list of alternatives (commas, "or", "/" and ";" separate them); filler words such as "experience" and "strong" are ignored; a wording the built-in skill list knows brings its other spellings along.
- It is **matched by words**, close together (within about five words), exactly like the JD skills. It does not understand meaning: "raising debt from banks" matches "raised INR 650 crore of debt from 11 banks", but not "managed lender relationships".
- A criterion the CV does not show appears in the top reasons ("Missing what you asked for") and becomes a **screening question** — it may simply be unwritten.
- Up to the limits in the dialog; removing all of them takes the part out of the score again.

## Your findings — what the candidate told you
Every question and every "probe" in the report has **Record what you found**. After the call you write what the candidate said and choose what it means; the score updates at once and the report shows what changed ("Moved from 62% to 71% because of your findings").
- **A skill or fact the CV did not show** (question about a missing skill or criterion): *Has it* (counts as shown), *Partly* (counts as half) or *Does not have it* (counts as absent). This **replaces the CV's own match** for that item, so it can raise or lower the score by the item's share of the part.
- **Anything else** (notice period, motivation, a gap, "more senior than the CV suggests"): *Improves a lot (+6)*, *a little (+3)*, *no change*, *lowers a little (−3)*, *a lot (−6)*. These add to the total directly, and **all general findings together can move a score by at most ±15 points** — a few phone-call impressions cannot overturn what the CV shows.
- **Add something else you found out** on the profile lets you record a point that no question covered (reason for leaving, a competing offer …).
- The report lists each finding with the points it contributed (worked out by leaving it out and re-scoring). Findings are stored per candidate **per mandate**, deleted with them, and included in the nightly backup. They are your judgement: the app applies them, it does not check them.

## The report
1. **Why this score — top 5 reasons**: the biggest gains and losses, each with the numbers behind it (points gained or lost). Always a mix of good and bad when both exist.
2. **How the score was made up**: each part, points out of weight, with its one-line explanation.
3. **Suggested approach**: fast-track / screening call first / hold / do not submit; then the specific next steps (test the missing required skills, settle location, say the budget early, probe over-qualification or job-hopping) and a one-line way to present them to the client.
4. **Questions to ask when you screen** (up to 10, each with *why*): the required skills the CV does not show, a concrete example for the central skills, experience or seniority gaps, relocation, notice period, compensation (with the mandate's budget), motivation, short stays and unexplained gaps. *Copy* puts them on the clipboard; *Copy the whole screening sheet* gives questions, reasons and probes as plain text.
5. **Probe — missing or unclear in the CV**: required skills not shown, claims made once with no example, no numbers at all, team size / P&L / reporting line not stated, undated jobs, gaps (with the dates), short stays, a step down in level, a very thin CV, details not yet on the profile.
6. **Confidence**: *low* or *treat with care* when the JD is short, few requirements could be read, the CV is thin, or several parts could not be assessed.

## What it does not do — read this before trusting a number
- **It is rules, not understanding.** It matches words (with plurals, abbreviations and synonyms from the built-in list). It cannot tell that "led a turnaround of a loss-making plant" implies cost control, cannot weigh the quality of a company, and a skill written in an unusual way may be missed. A listed skill that is *absent* from the CV may simply be unwritten — the report says so and turns it into a question.
- **It reads only what the CV says.** Scanned or photographed CVs have no text and cannot be scored (the page says so). Only the first 8 pages are read.
- **Industry** is judged from sector words, not company names ("Hindustan Unilever" without the word FMCG will not count). Treat it as a hint.
- **Calibrated on made-up cases** (a strong, a good, a partial, and two unrelated CVs against a CFO job; software and HR roles; thin JDs; messy dates): they rank in the right order and land in the right bands (`src/domain/scoring/scoring.test.ts`). It has not been validated against real hiring outcomes — **use it to rank and to prepare the call, not to reject people.** If a score looks wrong, the reasons show why; the vocabulary (`src/domain/scoring/vocab.ts`) is a plain list you can extend.
- An **AI-assisted** reading (nuance, implied skills) is possible but would send the CV and JD text to a language-model service; it is **not** part of this release and would need your explicit go-ahead, a key and a consent step.

## Privacy
Everything is read and calculated **on your device**. The CV and JD text are read in the browser, scored in the browser, and only the finished result (and the plain text, so a score can be recalculated later) is saved in **your own database**. **No CV or JD text goes to any AI or third-party service** — the end-to-end test records every network request during an upload and fails if any host other than the app and its own database is contacted. The saved text lives in separate tables (`candidate_file_text`, `mandate_document_text`) so the audit log never copies it.

## Out of date
A score remembers what it was calculated from. It is marked **out of date (\*)** — and **Score now** appears — when the candidate's newest CV, the mandate's JD, the engine version, the mandate's extra criteria, the candidate's findings, or a detail it uses (title, company, location, expected pay, notice period, relocation; the mandate's title, location, level, work mode, budget) has changed. Deleting a CV or JD also makes it out of date. Old uploads without stored text are downloaded and read on your device the first time they are scored.

## For developers
- Engine (pure, no I/O, fully tested): `src/domain/scoring/` — `text.ts` (normalise/stem), `vocab.ts` (skills, industries, degrees, functions, seniority ladder, city regions), `match.ts`, `jd.ts` (reads a JD: sections, weights, years, level), `cv.ts` (dates, gaps, titles, numbers), `criteria.ts` (turns a criterion into a searchable term), `fit.ts` (components, reasons, approach, questions, probes, findings and the leave-one-out `adjustments`, `screeningSheet`). Current engine `fit-2` (adds criteria and findings). Bump `ENGINE` when rules change so stored scores show as out of date.
- Orchestration: `src/features/fit/scoring.ts` (`scoreCandidate`, `scoreMany`, `scoreAfterCv`, `fitState`). UI: `FitReport.tsx`, `FitTab.tsx`. Data: `supabase/migrations/20261202000003_fit_scores.sql` (3 new tables, owner-only RLS, guard triggers; nothing existing changes), `20261203000001_screening_findings_and_criteria.sql` (`screening_findings`, `mandate_criteria`, the `slate_save_mandate_criteria` RPC) and `supabase/tests/fit.test.ts`. UI: `src/features/fit/Findings.tsx` (the answer boxes), `src/features/mandates/CriteriaDialog.tsx`.
- Test files for the end-to-end test come from `scripts/fixtures/make_fit_fixtures.py` (reads `src/domain/scoring/fixtures.ts`).
