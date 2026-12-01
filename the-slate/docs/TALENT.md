# Talent Pool — second contacts, Upload CV, Call / WhatsApp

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
- **Not read:** scanned or photographed CVs (no text to read — no OCR), password-protected files. Only the first 8 pages are read.
- Reading never invents: a field the CV does not clearly give is left empty and listed as "Not provided".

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
- To improve accuracy: add a CV that read wrongly as a text case in `cvParser.hard.test.ts` first, then fix the rule.
