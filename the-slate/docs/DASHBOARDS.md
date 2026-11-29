# Dashboards & charts

Three places show charts: **Dashboard** (Mandates and Candidates tabs), the strip at the top of **Mandates**, and the **Productivity trends** block on **The Slate**. All are drawn from your database records; nothing is hard-coded.

## How to read and use them
| You want to… | Do this |
|---|---|
| See exact values | Hover (or Tab to) any bar, slice, tile or point. Line charts: hover, or focus the chart and use **← →**, **Esc** to leave |
| Focus every chart on one thing | Click a slice, bar or tile (a status, priority, level, location, company, source). A gold chip appears above the charts; every other chart follows. Click again, or press **×** on the chip, to release |
| Change the period | Dashboard → **Period** (7 days · 30 days · 3 months · 6 months · 1 year). Daily buckets up to 31 days, weekly up to 26 weeks, then 4-week buckets |
| See what changed | Every headline tile shows ▲/▼ and a % against the **previous period of the same length**. Colour = direction × whether up is good (more rejections is red; more joinings is green). The arrow and the words carry it without colour |
| Read the numbers as a table | Each chart card has a **Table** button (same values, screen-reader friendly) |
| Show or hide a line | Click its name in the legend above the line chart |
| Preview before you have data | Switch on **Preview with sample data** (clearly labelled SAMPLE, in memory only, nothing saved or sent anywhere) |

## What each chart answers
**Mandates tab** — *What stands out* (auto findings) · tiles: open mandates, opened, filled, average time to fill, candidates added, offers, joinings, needs attention · *Flow over time* · *Mandate health* (donut) · *Priority × status* · *Hiring level* · *Where the work is* (treemap: size = how many, colour = how old; toggle open mandates / candidates) · *Location league* · *Company-wise* · *Requirement aging* (by company / location / level / agency / mandate) · *Conversion funnel* (flags the biggest leak) · *Agency-wise delivery* · *Daily activity* · *Critical attention* · *Joining tracker*.
**Candidates tab** — findings · tiles: candidates, added, in process, selections, offers, joinings, rejections, drop-outs · *Candidate movement over time* · *Status mix* · *Source mix* · *Pipeline by stage* · *Conversion funnel* · *Source quality* (share of candidates vs share of those who joined) · *Where candidates are based* · *Mandate-wise* · *Company-wise* · *Rejections & drop-outs* (separate events, with reasons) · *Daily candidate activity* · *Upcoming joiners*.
**Mandates page** — status donut, open mandates by location, new mandates per week; clicking filters the list below.
**The Slate** — completion rate and tasks completed vs the previous period, planned vs completed per day, effort mix by difficulty, estimated vs scheduled time (kept separate, as designed), 13-week consistency calendar.

## Rules behind the numbers
- **Opened** = the mandate's received date (else the day it was created). **Filled / cancelled** = the day it closed. **Offers, joinings, selections, rejections, drop-outs** = the day the status history records the change. **Time to fill** = work-start date → close date, for mandates filled in the period.
- **Funnel** = "ever reached": a candidate counts at every funnel stage up to the furthest one they have been in (history + current stage). It is computed from the status history in the browser, so it follows the focus chips.
- **Open mandates tile** compares today with the count at the start of the period (opened minus closed up to that day).
- A chart that is *itself* the control for a dimension ignores that dimension's focus, so you can always switch to another value.
- Activity charts come from recorded events and are not affected by the focus (events are not tied to a mandate attribute).

## "What stands out" — the rules (no AI, no guessing)
Findings appear only when their condition and a **minimum sample** are met, worst first, at most six:
critical mandate idle ≥ your inactivity threshold · mandates past target close · open mandates with no candidates after 3 days · one location holding ≥ 40 % of open mandates (≥ 3 open) · a location whose average age is ≥ 25 % above the rest (≥ 2 mandates, ≥ 14 days) · mandate intake or candidate sourcing ±30 % vs the previous period (≥ 4 / ≥ 6 items) · offers ±30 % (≥ 3) · rejections or drop-outs up ≥ 50 % (≥ 4 / ≥ 3) · time to fill ±20 % · the funnel step losing most (judged only where ≥ 5 entered, shown if ≤ 50 % move on) · a source supplying ≥ 35 % of candidates with no joiners, or converting best (≥ 5 candidates, ≥ 2 joiners) · joinings within 7 days, joinings marked at risk. Definitions live in `src/domain/dash.ts` and are unit-tested.

## Colour, accessibility, performance
- **Palette** (validated for the night-blue surface with the dataviz validator): gold `#BC9619`, blue `#4F8FEA`, green `#1FA463`, violet `#9A78E6`, orange `#E0783A`, teal `#13A8A2`, plus neutral grey for "Other". Worst adjacent colour-blind separation ΔE 13.8 (target ≥ 8), normal vision ΔE 23.2 (floor 15), all ≥ 3:1 contrast, lightness inside the dark band. A colour always means the same thing (e.g. green = joined, violet = offered); filtering never repaints the survivors; more than six categories fold into grey "Other".
- Status colours (green healthy, amber idle, blue on hold, red overdue, grey closed) always come with a label and a count — colour is never the only channel. Legends are real buttons with `aria-pressed`; every chart has a table view and an accessible name; focus is visible; reduced-motion and forced-colours are honoured.
- Charts are plain SVG/HTML (no chart library): the whole dashboard chunk is ~25 kB gzipped and loads only when you open it.
- Donuts are used only for ≤ 7 parts and always sit beside a legend that lists every name, count and share; ranked bars are used wherever the job is comparing.

## Extending
Pure calculations: `src/domain/dash.ts` (+ `dash.test.ts`). Chart components: `src/ui/viz/` (`scale.ts` geometry, `parts.tsx` tiles/tooltip/legend/card, `charts.tsx` donut/bars/columns/trend, `charts2.tsx` treemap/heatmap/funnel). Data bundle for both real and sample data: `src/features/dashboard/useDash.ts`.
