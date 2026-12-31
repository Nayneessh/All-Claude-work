# Signals and the assistant as a partner (31 Dec 2026)

**What it is.** Predictions made by *code*, from your own records, shown on the screens and handed to the assistant as the only basis it may use to talk about the future. The AI explains, advises and counsels from them; it may not invent a probability.

| Where | What you see | Worked out from |
|---|---|---|
| Dashboard | **Radar**: the three searches and the three people most at risk, one line of why each, a button *Ask AI what to do first* | all open searches and every selected / offered candidate |
| A search | **Forecast**: pace (ahead / on track / behind / cannot forecast), likely fill date, risk, the reasons in words, the next step, and the basis | days open, target date, idle days, live / selected / offered candidates, checklist, who the search waits on, **your own filled searches** |
| A candidate who is selected or offered | **Joining outlook**: *Likely to slip / Watch closely / Looks safe*, the reasons, the next step | notice period, how long the offer has been out, joining date and its status, whether the offer meets what they said they expect (no figure is shown) |
| The Slate | **Today's load**: planned minutes against a 7½-hour day, with a button to rebalance or plan | the day's scheduled minutes, overdue tasks |

**How honest it is.** With fewer than three filled searches in your records the forecast says so and falls back on the tool's 30-day clock; it is never marked better than *low* confidence below five, and never claims certainty. Every card says what it rests on. The code is `src/domain/signals.ts` (17 unit tests); nothing is stored and nothing leaves the device for the cards.

**How the AI uses it.** When a question is about risk, the future, a decision or a worry, the app attaches the same signals to the question (`SIGNALS FOR THIS MANDATE`, `JOINING OUTLOOK`, `RADAR`). The assistant's instructions (`supabase/functions/slate-ai/chat.ts`, rule 3b) say:
- **Predict** only from those signals, in their words, never a percentage or a date they do not give; with none, say it cannot be predicted from the records and name what to watch.
- **Counsel** (a stretched recruiter, a hesitating candidate, a hard conversation): the first line says in plain words what the person is facing, then at most four concrete moves with the exact words to say, then one question or step — even when look-ups are also run.
- **Solve** (a decision): the recommendation first, then why, how, and what could go wrong.
- **Intuition**: name the pattern in the facts and the one thing to check, as a read, not a fact.
- **Heart**: acknowledge effort and fear before advice; never flatter, never scold; keep a candidate's dignity in every draft.
- A counsel, prediction or decision question gets a second, reasoned step after the look-ups (`wantsAnalysis`), and that step carries the same signals.

**AI on every page.** Every working page has an AI strip with chips for what that page needs (predict, counsel, solve, write); **Settings** has one too. **Tidy with AI** sits under the comment boxes (a candidate's comment, a search's comment, a call finding): it proposes a cleaner note beside yours and changes nothing until you press *Use this*. Phone numbers, e-mail addresses and links are swapped for markers before anything is sent and put back afterwards; a result that loses or changes a marker is refused.

**What it cannot do.** It cannot read a mind, and a free model is not a person: the "heart" is a way of speaking that is checked by tests and live runs, not a feeling. A forecast on a handful of searches is a rule of thumb. The assistant still saves nothing without your *Confirm*.

**Limit that matters most.** A free OpenRouter account allows 50 AI requests a day (about 1,000 once $10 of credit has ever been bought). Signals, cards and plain look-ups cost nothing; chips marked AI, Tidy and free-form questions cost one request each (counsel and decision questions with look-ups cost two).
