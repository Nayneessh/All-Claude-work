# The assistant — a small recruiting chatbot inside The Slate

A round **Ask** button sits at the bottom right of **every page**. Open it and type. It answers from your live records, prepares call plans, builds search strategies, shows the dashboard, and can add tasks, notes and pipeline moves — **but nothing is saved until you press Confirm**.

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
