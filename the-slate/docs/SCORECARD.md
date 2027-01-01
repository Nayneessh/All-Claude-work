# Candidate scorecard — a one-page PDF or image to send to the people who decide

> **Removed on 1 Jan 2027** with the built-in score. The candidate report is now the short AI report (PDF, `docs/AI.md`), without call preparation.


Added 6 Dec 2026. It changes nothing that already existed: no data, no table, no calculation. It reads what the report already shows and puts it on a page.

## Where it is
Open any candidate's score — on the profile (**Fit & screening**) or from the mandate page (click the percentage) — and press **Scorecard (PDF / image)** in the row of buttons under the report (next to *Copy the whole screening sheet*). A window opens with a live preview of page 1, a **Prepared by** field, a box for **your note** and a box for **the call transcript**, and two buttons: **Save as PDF** and **Save as image (page 1)**.

## What is on it
**Page 1 — the one-pager** (A4, green header, gold rules, cream paper):
1. **Header**: the candidate, the role and company, the mandate, **PREPARED BY - NAME** top right, in capitals (the name comes from the *Prepared by* field, which starts as *Nayneessh Joshi* and is remembered on this device); the **score in a ring** with its band (Strong / Good / Possible / Weak fit) and the date it was calculated; two **bar graphs**: *CV against the JD* and *After the call findings* (with how many points your findings moved it).
2. **How the score was made**: one bar per part (skills, kind of role, years, seniority, industry, qualifications, location, your extra criteria), points over weight, and the sentence that explains it.
3. **What we set out to probe — and what was found**: every question and probe the report suggested that you recorded something against, with *why it was probed*, **your words**, how many points it moved the score and what the tool understood from it. The findings that moved the score most come first. Your own extra findings ("Competing offer", "Reason for leaving") are included.
4. **Your note** for the stakeholders (optional), at the foot — up to nine lines on page 1.

**Further pages** (the "annexure") **exist only when there is something to put on them**: a note longer than nine lines, findings that did not fit page 1 (in full), and the **call transcript**, in full, set out as a conversation when lines start with a name (`Recruiter: …`, `Rajiv (00:12): …`). Spacing never opens a page or fills one on its own, so there is no blank last page. A full transcript cannot be a one-pager, so it follows the scorecard; page 1 always stands alone. The "still to probe" list and the "questions covered / gaps probed" bars are not on the card — they are covered in the discussion.

## What it does not do
- **Nothing is sent or stored.** The page is drawn in your browser. No server, no AI service, no database row. Your note and transcript are kept **only in this browser** (so you can come back to them) under the key `slate:scorecard:<candidate>:<mandate>` — press **Clear note and transcript** to remove them. On a shared computer, clear them.
- **An out-of-date score is not turned into a scorecard.** If the CV, the JD or the candidate's details changed since the score was calculated, the buttons are off and the window says so: re-score, then make it.
- It does not decide anything: the footer says the score is a guide.

## Limits
- Note: 1,500 characters. Transcript: 120,000 characters (about 20,000 words); beyond that it is cut and the page says so.
- The PDF is made of page images (page 1 at 200 dpi, transcript pages at 150 dpi — a long call stays e-mailable, about 0.5 MB a page) with an **invisible text layer** so the words can be searched and copied. In that layer "₹" is written "Rs" and letters outside Western European alphabets as "?"; what is *drawn* is unaffected (Hindi, Tamil and other scripts print correctly).
- Page 1 holds as many findings as fit (the richest layout first, then lighter ones); the rest follow in full on page 2.

## For developers
- `src/lib/scorecard/card.ts` — what goes on each page and how it is drawn (plain 2D canvas, in points; pure and testable). `pdf.ts` — a small PDF writer (page images + invisible text, no library). `save.ts` — save a file on the device.
- `src/features/fit/Scorecard.tsx` — the button and the window. `FitReport.tsx` has one new optional `extra` slot for the button; nothing else in it changed.
- Tests: `src/lib/scorecard/scorecard.test.ts` (22: what goes on the card, no overflow with a dozen long findings, a 6,000-word transcript loses no word, the PDF is well formed and a real PDF reader reads it) and the end-to-end test *scorecard: one button on the report…* (downloads a real PDF and PNG, reads the PDF back, checks no host other than the app and its own database was contacted, nothing was written, readability and a phone width).
