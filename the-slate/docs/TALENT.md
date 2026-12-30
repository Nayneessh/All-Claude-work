# Talent Pool — second contacts, Upload CVs (one or many, also from a mandate), Call / WhatsApp, status, findings, delete, fit

## Second phone and second email
Every candidate can have an **optional second phone** and **optional second email** (Candidate form → *Second phone (optional)*, *Second email (optional)*). Neither is required. If given, they must be usable (same rules as the first).
They are shown on the profile, searched, and used for the duplicate warning: a person is flagged as "possibly already in your pool" if **any** of their numbers/addresses matches **any** of the existing person's — however the numbers are formatted.

## Upload CV (top of the Talent Pool)
**Upload CV** (button, top right) or the drop zone under the title. Choose or drop a PDF, Word `.docx` or old Word `.doc` (≤ 10 MB).
1. The CV is **read on your device** (PDF with a PDF engine that loads only for this; Word by opening the file). The file is not sent anywhere to be read.
2. The *New candidate* form opens **pre-filled** with what was found — **name, phone(s), email(s), current company, designation, location** — and a banner says what was read. Amber ⚑ = a guess, please check; dashed gold = not found.
3. **Nothing is saved until you press *Confirm & add candidate*.** The CV is then saved with the candidate (it does not need a mandate; link one later).
If the CV cannot be read (a scan, a protected PDF, a damaged file) the form still opens, empty, with the file attached and a plain explanation.

### How well does it read?
Honest numbers, from 28 sample CVs (11 real PDF / DOCX / DOC files in different layouts, then two further sets written without tuning to them: classic, two-column sidebar, LinkedIn export, Naukri style, labelled forms, Gulf-based, header-only contacts, oldest-first job lists, ID numbers, reference sections, education years, prose summaries…):
- **First run, before any fixing: 21 of 28 CVs had every field right (75%)**; the 7 misses were each a real flaw and were fixed at the root. After fixing, all 28 read correctly — but that is on files the rules were shaped by. **Expect real-world mistakes in roughly 1 CV in 5–10**, usually the company or designation (the hardest fields), occasionally the location. That is why the form always opens for review.
- Phone numbers and emails are the most reliable (found by pattern; dates, ID numbers, Aadhaar/PAN, salary figures and *reference* contacts are excluded). The name is cross-checked against the email address. Company/designation come from a labelled line, else the job marked *Present / Till date*, else the headline; when it had to guess, it says so.
- **Not read:** scanned or photographed CVs (no text to read — no OCR), password-protected files. Up to 150 pages are read (every page of any real CV).
- Reading never invents: a field the CV does not clearly give is left empty and listed as "Not provided".

## Upload many CVs at once
**Upload CVs** (or drop several files on the drop zone; one file works exactly as above). Up to **50 per batch** — more are trimmed with a message.
1. Each CV is **read on your device**, two at a time, and becomes a **candidate card** in a scrolling review list: name, current company, designation, phone, email, location, second phone/email — filled in from the CV. A status chip says *Ready*, *Check: no phone…*, *Type it in* (a scan or unreadable file — empty card, file still attached) or *Can't use this file* (not a PDF/Word file; it explains why and is never silently dropped).
2. **You scroll, fix anything that is off, and press Save** on a card — or **Save all** at the bottom. **Nothing is created until you save.** Each saved card collapses to a green line with *Open profile*; the CV is stored with the candidate.
3. At the top you may choose **one mandate** for the whole batch (they are added to it, the CVs are filed against it, and each saved card shows its **fit percentage** — `docs/SCORING.md`) and a **source**.
4. **Duplicates are held back.** A CV whose e-mail or number matches someone already in the pool — or another CV in the same batch — shows *Possible duplicate*; **Save is off** until you press *It is a different person* (or *Skip* it). *Skip* can be undone.
5. *Save all* saves every card that is ready, and says how many still need you (a missing name, a duplicate decision). Closing with unsaved cards asks first.

## From the mandate page — the mandate comes with the CV
The mandate page has **Upload CVs** (top, and in the empty table). It works exactly like the Talent Pool one — one file opens the pre-filled candidate form, several open the review queue — but **the mandate is already chosen** and carried through: the candidate is created on this mandate, the CV is filed against it, and the fit percentage appears in the table. Inside the *Add candidate* form, a new candidate also has **"Have the CV?"**: choose the file and the empty fields are filled from it (nothing you typed is overwritten). Nothing is saved until you confirm.

## Changing a candidate's status without leaving the mandate
Every row of the mandate's candidate table has **Update status**. It opens the same stage dialog as the profile (stage, a reason if rejecting or dropping, optional note), writes the same history, and the table refreshes in place. The profile is still one click away.

## Which agency submitted a candidate (12 Dec 2026)
In the candidate form, under *Source*, there is **Submitted by agency (optional)** — type the agency's name (your Agencies list is offered as suggestions). It is saved as the candidate's **source**, which is exactly how the dashboard's *Agency-wise delivery* already attributes candidates to agencies, so it counts there too, and the profile shows a purple **Agency: <name>** chip — the check you need when the invoice arrives. A name that matches your Agencies list (ignoring case and punctuation) is saved with that list's spelling; a new name is kept as typed. Leave it empty for candidates you found yourself; empty it on an existing candidate and the agency is cleared. The many-CV queue has **Submitted by agency, for all** for a batch from one agency. No database change: nothing new is stored.

## Checklist on a candidate (12 Dec 2026)
Profile → **Checklist**: type a step ("Collect two references"), optionally a due date, press **Add step**. Tick it when done; remove a step you added (with a confirmation). A step belongs to one of the candidate's mandates (that is how the checklist is stored): with several mandates you pick which; a candidate on no mandate yet is asked to be added to one first.

## Delete
Select mode (**Select** → tick cards → **Delete N**) and the per-profile **Delete** are described in `docs/DELETE.md`.

## Fit & screening (profile tab)
For every mandate with a job description: the fit percentage, the top 5 reasons, the suggested approach, the screening questions and what to probe — `docs/SCORING.md`.
**Record what you found:** under each question and probe, a box where you write what the candidate said — in your own words, no score. When you save, the CV and your words are compared with the job description (and the mandate's extra criteria) again and the score is recalculated; the report shows what was understood from your words and by how much the score moved. **Add something else you found out** covers points no question asked. The same findings show on the profile and on the mandate's report. Rules, limits and what is stored: `docs/SCORING.md` → *Your findings*.

## Call and message from the profile
Next to each number: **Call · WhatsApp · SMS · Copy**; next to each email: **Email · Copy**. The number itself is a link too — set in *Settings → Preferences → Clicking a phone number opens* (your calling app, or WhatsApp).
| Button | What it does | Limits |
|---|---|---|
| Call | `tel:` — hands the number to the calling app on the device: the dialler on a phone; Phone Link, FaceTime, Teams, Skype … on a laptop | If the laptop has no calling app registered, the browser may do nothing — install/choose one in the system's default-apps settings. THE SLATE does not place calls itself (that would need a telephony provider, e.g. Exotel/Twilio, with per-minute cost) |
| WhatsApp | `https://wa.me/<number>` — opens that person's chat (WhatsApp app or WhatsApp Web), optionally with your opening message typed in (never sent for you) | WhatsApp has **no link that starts a call**: tap its call icon inside the chat |
| SMS / Email | `sms:` / `mailto:` | Opens the device's messages / mail app |
Numbers typed without a country code get the **default country code** (Settings; 91 = India). A leading `+`, `00`, or the code itself is respected. A number that can't be a phone number shows "Cannot dial — check the number".
**Hide candidate phone, email and pay** (Settings) hides the numbers *and* disables the buttons until you press **Reveal** — so a call/chat can't be started from a shared screen by accident.
**Opening message** (Settings): e.g. `Hi {first_name}, ` — placeholders `{first_name}` and `{name}`.

## Search
Type a number in **any** formatting — `9820012345`, `98200-12345`, `+91 98200 12345` — and every person with that number (first or second) is found. Second emails are searched too. The two numbers of one person are compared separately (no false match across them).

## For developers
- Database: `supabase/migrations/20261201000001_candidate_alternate_contacts.sql` — two new nullable columns (`candidates.phone2`, `email2`), `candidate_files.mandate_id` made optional, and replacement `slate_save_candidate` / `slate_search_candidates` (same signatures, so grants are unchanged). Additive; existing rows untouched.
- Number/links logic: `src/domain/contact.ts` (+ `contact.test.ts`). UI: `src/features/talent/ContactActions.tsx`.
- CV reading: `src/lib/cvText.ts` (PDF / DOCX → text), `src/lib/wordDoc.ts` (binary `.doc`: compound-file reader + piece table), `src/lib/pdfjsBrowser.ts` (lazy PDF engine, worker served from our own origin — the CSP is unchanged), `src/domain/cv/cvParser.ts` (rules), `src/lib/cvImport.ts` (glue). Tests: `src/domain/cv/*.test.ts` on real files in `src/domain/cv/fixtures/` (regenerate with `python3 scripts/fixtures/make_cv_fixtures.py`).
- Shared CV intake (Talent Pool and mandate page): `src/features/talent/CvIntake.tsx` (`useCvIntake({ presetMandateId })`); the status dialog is `StageDialog` reused from the profile.
- Many CVs: `src/features/talent/BulkCv.tsx` (queue, reading, duplicate holds, save), `duplicates.ts` (shared with the single form), `src/ui/Selection.tsx`. Test: *several CVs at once …*.
- To improve accuracy: add a CV that read wrongly as a text case in `cvParser.hard.test.ts` first, then fix the rule.
