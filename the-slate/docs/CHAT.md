# The assistant — a small recruiting chatbot inside The Slate

A round **Ask AI** button sits at the bottom right of **every page**, and a gold **AI strip** at the top of every working page (Dashboard, Mandates, a mandate, Talent Pool, a candidate, The Slate, SOP) offers ready-made questions for that page. Open it and type. It answers from your live records, prepares call plans, builds search strategies, shows the dashboard, and can add tasks, notes and pipeline moves — **but nothing is saved until you press Confirm**.

On a candidate page or a mandate page it knows where you are: "this candidate", "this mandate" and "her" refer to what is on screen.

## What you can ask

| You type | You get |
|---|---|
| *show the dashboard* · *how am I doing* | the headline tiles, mandates by health, candidates by status, open mandates by priority, who is joining, tasks today and overdue, and **Needs attention** (overdue first, then critical and idle) with links; *Open the full dashboard* |
| *keywords for CFO Infinx* · *search strategy for this mandate* | titles to search, skills, employers to look at, words to leave out and ready-to-paste Boolean strings. From the AI reading of the job description when one exists, otherwise from the built-in keyword finder (it says which, and says so when there is only a job title to go on) |
| *prep me for my call with Asha Rao* | **before the interview:** how to open, talking points, questions to ask, what to probe (each tied to a gap or risk), what is already settled on your calls, facts to confirm, pay / notice / offers, likely objections. *Copy all* puts it on the clipboard. Built from the CV, the job description, your extra criteria and your own call notes; if nothing is stored it says so instead of inventing a plan |
| *tell me about Asha Rao* | the candidate's details, stage per mandate, built-in score, AI read if any, latest notes |
| *list open mandates* · *critical mandates in Mumbai* · *what is the status of VP Sales* · *who is joining this month* | the same lists the Mandates page and Dashboard show (the chat uses their own functions, so the numbers always agree) |
| *my tasks today* · *what is overdue* | your Slate tasks, including repeating ones for that day |
| *how do I handle a counter-offer?* · *how do I read a CV with job hops?* | recruiting advice in words (needs the AI) |

## The AI strip, and asking the AI to write

Each working page starts with a thin gold strip: **AI · Ask the AI about this page** and a few chips. A chip is just a ready-made question — it opens the assistant and sends it, so nothing is hidden behind a small button. The first time, the assistant asks the one-time choice (*Use the AI* / *Quick answers only*) and then sends the question by itself. Chips marked as plain look-ups (e.g. *Search strategy*, *Prep me for the call*, *My tasks today*) are answered at once from your records and use **no** AI request; the others use one.

| Page | Chips |
|---|---|
| Dashboard | Brief me for today · Which mandate needs me most? · Who is joining soon? |
| Mandates | Where am I falling behind? · Critical mandates · Who is joining soon? |
| A mandate | Search strategy · Who to push first? · Write a client update · Write an outreach message |
| Talent Pool | Candidates in process · Who is joining soon? · Reading a CV with job hops |
| A candidate | Prep me for the call · Write a follow-up · Write a submission note · Give me an honest read |
| The Slate | Plan my day · What is overdue? · My tasks today |
| SOP | Move a candidate to the next stage · Add many tasks at once |

**Writing from your own records.** When a message goes to the AI, the app attaches a short digest of the page that is open (`src/domain/chat/facts.ts`): the candidate or the mandate on screen with its candidates, stages, statuses and fit scores, the AI reading of the job description if one was made, your tasks for today and overdue when you ask about your day, the dashboard when you ask for a brief. It is built from the same look-ups that fill the chat's cards, so it holds only what you are looking at — **never phone numbers, e-mail addresses, pay, notice periods, CVs, notes or comments**; the server removes identifiers once more and masks the name of a confidential client. The model may write from those facts and from nothing else (a summary, a plan for the day, who to push first, a WhatsApp or e-mail message, a client update, a submission note) and says what is missing instead of inventing it. The finished text appears as the reply with a **Copy** button.

**The day's AI requests.** The owner's assistant header and AI strip show *AI requests left today: N of 50* (the service's own count, read by the `slate-ai` health call for a signed-in user only; cached for a minute; nothing is shown when it cannot be read). A limited-access profile does not see the number. Plain look-ups cost no request.

## How a message is understood (30 Dec 2026)

In this order — the first that applies answers:
1. **A list of tasks to lay out in a time window** — e.g. *"Put all the below tasks in The Slate. Starting from 11 AM until 7:30 PM today. Roughly give 30 mins to each task."* followed by one task per line with its effort at the end (`Quick meeting with Aniket - focus`). The tasks are placed one after another by code (17 tasks × 30 min = 11:00 AM to 7:30 PM), a title may contain dashes (`Interview - Divya - CHRO office - extra focus`), and you get one preview card with the layout, a note if they do not fit the window and a note for lines with no effort (saved as Moderate). Nothing is saved until **Confirm**. Needs a start time; length defaults to 30 min; "tomorrow" / a weekday and "45 minutes each" work.
2. **Tasks typed as `Task - Time - Effort - Category`** (below).
3. **An offer brief** (below) — only when the message is short or carries amounts; one line of a long list that says "prepare offer proposal" is not a request to work out an offer.
4. **Short phrases the app understands itself** ("my tasks today", "keywords for CFO", "who is joining soon") — only for a message that is one short sentence. A long or multi-line message, or one with two requests in it ("…and also add a task…"), is **never** decided by a keyword: with the AI on it goes to the AI, which reads the whole of it.
5. **Everything else → the AI**, which can answer in words, write (see above), look things up on your screen and prepare changes for you to confirm — several in one go ("how should I handle this, and add a task to call him back tomorrow at 10").

**Two steps for a question that asks for a view.** "Who among the joiners might drop out? Give me a view." / "Which mandate needs me most, and why?": the AI first plans the look-ups, the app runs them, then the AI is asked once more **with what they found** (names, stages, statuses, scores — never contact details or pay) and answers from it, with the real rows still shown underneath. A plain list request ("list open mandates") needs one request or none. Each AI step uses one of the day's free requests.

## Offer proposals — worked out by code, not by the AI

Type (or press **Prepare an offer** on a candidate page and follow the example) something like:

```
Prepare an offer proposal. Budget 1.80 Crore (fixed + variable), 75% fixed and 25% variable.
ESOPs are 60% of the fixed pay, vesting equally over 3 years, over and above the budget.
The candidate draws 1.78 Crore: 1.43 Crore fixed and 34 Lac variable.
```

Any wording works (typos too; amounts need a unit: Cr, Crore, Lac, LPA). You get one card, in a second, with **no AI request**:
- **The offer within the rules** — fixed, variable, cash CTC, the ESOP grant and what vests each year, the total a year and over the vesting years — set against what the candidate draws now, row by row, in Lac / Cr and %. (For the example: fixed 1.35 Cr, variable 45 Lac, ESOPs 81 Lac = 27 Lac a year, total 2.07 Cr a year.)
- **The problem to fix** when the rule pays a lower FIXED amount than they draw now (here 8 Lac lower): fixed pay at parity (needs approval: same cash cost, outside the split), a one-time joining bonus equal to the gap, or a guaranteed first-year variable.
- **How to put it to the candidate**, a **draft message** (first name and the one live role if their page is open; never their current pay) with *Copy all*, and **Check before you send** (what was assumed, a mismatch such as 143 + 34 ≠ 178, what ESOP value depends on).

Why code and not the AI: a free language model cannot be trusted to split 1.80 Cr by 75 / 25 or to notice a fixed-pay cut; and the figures — the candidate's pay — must stay on your screen. The card is not added to what later AI questions can see. If something is missing the assistant says exactly what ("I still need the budget…") instead of guessing. Words such as "offered" or "offers", or a question like "how do I handle a counter-offer?", are not offer requests. Code: `src/domain/offer.ts` (the sums and the reading), `src/domain/chat/offerCard.ts` (the card).

## Adding tasks — several at once

Type one task per line as **Task name - Time - Effort - Category**:

```
Call Rahul Sharma - 4pm - easy - Calls
Review 5 CVs - tomorrow 11am - focus - Sourcing
Update tracker - 6 pm - moderate - Admin
```

- You get **one preview card** listing every task with its date, time, effort and category; **Confirm** saves them all, **Cancel** saves none. Saved tasks appear on The Slate and its calendar.
- Parts can come in any order and any may be left out: a time ("4pm", "16:30", "tomorrow 11am", "Fri 3pm", "9-10am"), an effort (easy · moderate · focus · …), a category (matched to your existing categories; a new name is kept and shown as *new*). Separators are a spaced dash, a pipe or a tab. A header line such as "Add these tasks to my slate:" is ignored. Up to 50 lines. A line with no usable name is skipped and reported.
- Tasks need **no AI** — this works with the AI switched off.

## Notes and pipeline moves

*"add a note on Divya that she is open to relocating"* and *"move Divya to Round 1"* each produce a preview card (candidate, mandate, text or stage). **Confirm** saves; **Cancel** does nothing. Rules enforced by the app, not by the AI:
- Moves go only to **progress** stages. *Rejected, dropped, offered, selected and joined* are refused with a link to the candidate page, where the dialogs collect the reason, dates and CTC that those steps need.
- If a name matches several candidates or mandates the assistant asks which one.

## Two layers

1. **Instant answers — no AI.** Task lines, "show the dashboard", "keywords for …", "prep me for …", "tell me about …", "my tasks today", plain mandate/candidate/joiner lists and filters are read by the app itself and answered immediately. They work when the AI is off, busy or not set up.
2. **AI — for everything else.** A free-form message ("which of my mandates needs me most this week?", "only the Mumbai ones", "what should I ask about notice periods?") makes **one** request to a free model (through OpenRouter, in the `slate-ai` edge function). The model returns a *plan*: a short reply and up to **three** look-ups or prepared changes from a fixed list of 13 (overview, dashboard, list mandates, one mandate, list candidates, upcoming joiners, one candidate, search strategy, interview prep, list tasks, add tasks, add a note, move a stage). **The app runs them on your screen from your own data** — the model never sees the results and cannot read the database. Anything not on the list, any extra argument and any over-long value is dropped by code.

If the AI fails (busy, over its daily limit, no key), the plain readers answer when they can and the note says why; otherwise you get the list of things it can do.

## What goes to the AI — and when

Only when the AI is on **and** the message is not one of the instant kinds. The first time, the box asks (*Use the AI* / *Quick answers only*); the choice is remembered on this device and the **AI on / off** switch at the top changes it.

- **Sent:** your message (any phone number, e-mail address or link you type is removed first; **names are not masked** — the model needs them to understand "move Divya"), the last few exchanges including what was shown (names, titles, companies, places, statuses, dates, counts), the names of your pipeline stages and task categories, which page you are on (a name, not an id), today's date.
- **Also sent, for questions that need it:** the page digest described above (names, titles, companies, places, stages, statuses, fit scores, task titles and times).
- **Never sent:** phone numbers, e-mail addresses, CVs, notes or comments, links or record ids, offered CTC, pay and notice facts (those appear on your screen only).
- Free models may keep what they are sent. For a candidate you must not expose, use the instant answers or switch the AI off.
- Confirmed changes are saved by the app with your own sign-in, under the same security rules as the rest of The Slate.

## Switching the AI on (one-time, yours to do)

The same server setup as the AI reader (`docs/AI.md`): the secret `OPENROUTER_API_KEY` (free key from openrouter.ai) on the `slate-ai` edge function. **No Anthropic key is needed.** If **only** `ANTHROPIC_API_KEY` is set, `SLATE_AI_PROVIDER=auto` uses Claude instead and the chat then costs a small amount per message; set `SLATE_AI_PROVIDER=openrouter` to forbid that.

**Limits of free models:** about 50 free requests a day in total on a free OpenRouter account (20 a minute), **shared with the CV and job-description reads**, and replies can take 20–90 seconds. Every free-form chat message is one request; instant answers and tasks use none. Check the daily count before a day of heavy screening.

## How it is built

- `src/domain/chat/` — pure, tested code: `taskLines.ts` (the task-line parser), `intents.ts` (AI-free routing), `exec.ts` (runs each tool against your loaded data and returns rows, tiles, bars, sections, links or a *pending action*), `extra.ts` (dashboard, interview prep, search strategy, name finding), `tools.ts` and `router.ts` (the original look-ups and quick reader).
- `src/features/chat/` — `ChatDock.tsx` (panel, preview cards), `useChat.ts` (send order: task lines → instant intents → AI plan; confirm / cancel; refreshes the affected screens after a save), `loaders.ts` (reads only what a question needs).
- `supabase/functions/slate-ai/chat.ts` — the `chat` task: the portal guide, the tool list and the rules given to the model, and `checkChat`, which validates the plan (whitelist of tools, at most 3, allowed arguments only, length caps). Wired in `logic.ts` / `run.ts`.
- The older `slate-chat` function (Anthropic-only, tool-calling) is **no longer called** by the app. It can stay deployed or be deleted.
- Adding a look-up: implement it in `exec.ts`, add its name and allowed arguments to `CHAT_TOOLS` in `chat.ts`, and describe it in the prompt there. A test fails if the lists differ.

## Limits (stated, not hidden)

- Free models sometimes mis-plan. The safeguards are structural: reads show your own data, and every write needs your Confirm — a wrong plan costs a click, not a wrong record.
- Interview prep and search strategy are only as good as what is stored: with no job description or CV the output says what is missing rather than guessing.
- Not covered: SOP, checklists, deleting anything, editing a candidate's contact details, and the terminal stages (rejected, dropped, offered, selected, joined) — use the pages for those.
- The AI path was tested with a stand-in for the model (plans, failures, follow-ups, the confirm flow, what is sent) in a browser against a fake backend. It has **not been run against a live free model** from the build environment; try a few questions after deploying and check the OpenRouter daily count.

## 1 Jan 2027 — the chat does the work
- It no longer refuses general questions: recruitment and the portal first, then anything a capable colleague would answer.
- New confirmed actions, each a preview with *Confirm* / *Cancel*: set a mandate's priority, give a mandate to a recruiter (or take it back), correct a candidate's notice, pay, location, relocation, company, designation or benefits (shows *from → to*), remember a note about how you work.
- `web_search`: the answer replaces the planner's "let me look that up" and its sources are links that open in a new tab.
- Learned notes travel with every question as a block "What you have learned about this recruiter".

