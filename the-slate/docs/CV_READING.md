# Reading a CV — current company, designation and location

Upload a CV (one, or many at once) and the tool fills the candidate form. This page explains **how the three hard fields are found**, what the amber marks mean, and the optional AI double-check. Name, phone and e-mail are unchanged.

## The promise
- **Read on your device.** The file and its text stay in your browser. Nothing is sent anywhere unless you switch the optional AI double-check on (below).
- **Blank beats wrong.** If the CV names no place, *Current location* stays empty. If the tool is not sure of a value it still fills it, but marks it **amber — "please confirm"**.
- **Honest limit.** No reader — human or machine — is right on every CV. What the tool guarantees is that it never states a doubtful value as certain.

## How the current job is found (all rules, no key needed)
1. **Every dated entry is located first** — "Jan 2021 – Present", "03/2019 – Till date", "Since Mar 2020", "Present", "Ongoing". Education lines, certifications, awards, projects and a "Pursuing … 2024 – Present" course are never jobs.
2. **Each entry gets its title, employer and place from the lines around its dates.** Every piece of text is scored: *looks like a job title* (Head / Manager / Engineer …), *looks like an employer* (a legal ending such as Ltd / Pvt / Inc, a well-known employer, a capitalised name) or *looks like a place* (about 270 cities, plus states and countries). A title can sit above or below its dates, on the same line as the company or on its own line; the tool works out which layout *this* CV uses from its clearest entries, then reads the rest the same way.
3. **The current job** is the entry marked Present / Till date / Since…. Several marked (a parent company with several roles listed under it)? The latest role is the designation and the parent is the employer. Nothing marked? The most recent entry is used and flagged amber.
4. **Never mistaken for an employer:** a department ("Procurement"), a discipline ("Electrical Engineering"), a degree, a college, a client, "self-employed".
5. **Location, in this order:** a labelled *Location / Current location / Address* → the contact area at the top → the city of an address line → the city on the current job's line (flagged amber, because that is where the *job* is). Never taken from a university, an older job, a "relocate to …" preference or a list of cities. If none of these exist: **blank**.

## What the colours mean (candidate form and bulk queue)
| Mark | Meaning |
|---|---|
| nothing | read directly from a labelled or unambiguous place on the CV |
| amber **Inferred — please confirm** | a reasonable reading but not stated outright (most recent job used because none says Present; location taken from the job line; weak title or employer) |
| amber with a sentence | two readings were possible; the sentence says what the other one was |

## Optional AI double-check (off by default)
Settings → Preferences → **CV reader**. When switched on *and* an AI key is set on the server, the CV's text is sent once to the `slate-parse` function (kind `cv`), which asks the model for only three things — current company, designation, location — and **throws away any answer that does not quote the CV word for word** (the same anti-fabrication rule as the sentence reader). The two readings are then combined:
- the rules found nothing → the AI value is used, amber;
- both agree → kept, and any amber mark is cleared (two independent readers agree);
- they differ and the rules had flagged it → the AI value is used, amber, with both readings shown;
- they differ and the rules were confident → the rules' value is kept, amber, with the AI's reading shown.

The switch is **per device**, appears only when the server has a key, and is greyed out otherwise. Any AI problem (no key, timeout, bad answer) leaves the rule-based result exactly as it was. **Status: built and unit-tested with mocked answers; it cannot be live-verified until you set `ANTHROPIC_API_KEY`** (`docs/HANDOVER.md`).

## Where the code is
`src/domain/cv/{experience,places,companies,cvParser}.ts` (rules) · `src/lib/cvAi.ts` (switch, call, merge) · `supabase/functions/slate-parse` (`cv` kind + `validateCv`) · tests `src/domain/cv/cvExperience.test.ts` (31 invented CV layouts + adversarial cases that must NOT be mistaken for a job, company or place), `src/lib/cvAi.test.ts`, `supabase/tests/parse-validate.test.ts`. No real CV text, name, phone or e-mail is stored in the repository; test CVs are invented.
