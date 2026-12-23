# The chat box — ask your data in plain words

A small round **Ask** button sits at the bottom right of **every page**. Open it, type a question, press Enter. It answers from your live records and shows the result as rows you can click.

| You type | You get |
|---|---|
| *list of total open mandates* | every open mandate (active + on hold), highest priority first — status, priority, days open, candidates, target date; click one to open it |
| *critical mandates* · *which mandates are idle?* · *overdue mandates* · *mandates on hold* · *closed mandates* | the same list, filtered the way the Mandates page filters it |
| *open mandates in Mumbai* · *mandates for Acme* · *high priority mandates* | filtered by place, company or priority (the places and companies are the ones in your data) |
| *what is the status of VP Sales* | a status card: status, priority, days open, last activity, idle days, target date, candidates by status, what needs attention |
| *selected candidates* · *candidates for VP Sales* · *offered candidates in Acme* | candidates with their role, mandate, stage, status and joining date |
| *who is joining this month* · *joiners in the next 7 days* | the dashboard's joining list |
| *give me an overview* | the headline numbers |

It is **read-only**: it cannot add, change or delete anything, and it never shows phone numbers, e-mail addresses, CV text, notes or comments.

## Two layers
1. **Quick answers — always on, no AI, free.** Plain questions like the ones above are read by the app itself and answered instantly. They use the app's own functions (the Mandates page filter, the dashboard's counts and joiners list), so the chat can never give a different number from the screens. It also answers when Claude is off, down or not set up.
2. **Claude — optional, for everything else.** When Claude is switched on, a question the quick reader cannot fully understand ("which of my mandates needs me most this week?", "only the Mumbai ones", "compare …") goes to **Claude Haiku 5.5** (Anthropic). Claude cannot see your database: it can only ask the app to run the same five look-ups (overview, list mandates, one mandate's status, list candidates, upcoming joiners). The app runs them on your screen and hands the facts back; the tables you see are your real data, not Claude's words. If Claude cannot answer, the quick reading answers whenever it can, and says so.

## What is sent to Claude — and when
Only when Claude is on **and** the question is not a plain one. The first time, the box asks you (*Use Claude* / *Quick answers only*); the choice is remembered on this device and the **Claude on / off** switch at the top of the box changes it at any time. Sent: your question, the last few questions and answers, and the look-up results — names, titles, companies, places, statuses, dates, counts. **Never sent:** phone numbers, e-mail addresses, CV text, notes, comments, or any file. The look-up results are cut to 50 rows. Claude's own working ("thinking") is passed back only inside the one question that produced it and is not kept afterwards.

## Switching Claude on (one-time, yours to do)
Your claude.ai subscription (Pro / Max) does **not** include API access, and a web app may not use its sign-in. The chat needs an **Anthropic API key**, which comes from a separate **Claude Console** account (console.anthropic.com → API keys; pay-as-you-go billing, separate from the subscription).
1. Create the key in the Console.
2. Supabase dashboard → project *Hiring Copilot* → **Edge Functions → Secrets** → add `ANTHROPIC_API_KEY` = the key. (The same key also switches on the sentence reader and the optional CV double-check, `docs/HANDOVER.md` §2.)
3. Open the chat box: the grey note "Claude is not switched on yet" is replaced by the *Use Claude?* question.

Optional secret `SLATE_CHAT_MODEL` picks another model (default `claude-haiku-5-5`, chosen on 23 Dec 2026 for price; `claude-sonnet-5-5` is about twenty times dearer and `claude-opus-5-5` about forty times — use one only if Haiku's answers are not good enough). No code change needed.

**Cost (estimate, not measured — no key was available to run it):** about 7–9 thousand input tokens and about 1 thousand output tokens per free-form question (the look-up goes back and forth once) — roughly **US$0.0013 (about ₹0.1) per question on the default Haiku 5.5**, about twenty times that on Sonnet 5.5. Twenty free-form questions a day ≈ ₹2 a day, about ₹65 a month. Haiku 5.5's price is five times higher for any single prompt over 100,000 tokens; the chat's prompts are about 8,000. Plain questions cost nothing. The function also limits each user to 40 model calls a minute and 600 an hour.

**Paying:** the Claude API is **prepaid** — in the Console you buy credits (Billing), they are used up as questions are asked, they expire after a year and are not refundable; set a spend limit and, if you like, auto-reload.

## How it is built
- `src/domain/chat/tools.ts` — the five read-only look-ups and what they return (rows for the screen, compact facts for Claude, a one-line summary). `router.ts` — the quick reader. 37 unit tests.
- `src/features/chat/` — the button and panel (`ChatDock.tsx`, mounted once in the shell so it is on every page), the conversation and the look-up loop (`useChat.ts`), the call to the function (`chatClient.ts`).
- `supabase/functions/slate-chat/` — the edge function: holds the key, the instructions and the tool descriptions, checks the request, makes **one** model call per request through the official Anthropic SDK (`logic.ts` is the testable part). It never reads or writes recruitment data. Without the key it answers 503 and the app uses quick answers. Only a signed-in user may call it (it checks the sign-in itself, like `slate-parse`).
- Model call: Claude Haiku 5.5 (default; Sonnet 5.5 and Opus 5.5 take the same request), adaptive thinking left on, `effort: low`, no sampling parameters, no prefill, no forced tool choice, `max_tokens` 6000. The server-side refusal fallback is sent only to the models that have it (Sonnet, Opus, Fable), not to Haiku; if the API ever rejects it the same request is sent once without it.
- Adding a look-up: add it to `tools.ts` (and its input check), describe it in `TOOLS` in `supabase/functions/slate-chat/logic.ts` — a test fails if the two lists differ.

## Limits (stated, not hidden)
- The quick reader understands plain phrasing, not every phrasing; what it does not understand goes to Claude when that is on, otherwise it says what it can do.
- It covers mandates, candidates and joiners. **Not yet:** The Slate tasks, SOP, checklists, scores and screening findings.
- The Claude path was tested with a stand-in for Anthropic's service (the exact request the SDK sends, the look-up loop, follow-ups, failures) and **has not been run against the real service** — that needs the key. Check it with a few questions after setting the key.
- Answers about a mandate named loosely ask "which one?" when several match.
