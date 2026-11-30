# Dashboards & charts

Three places show charts: **Dashboard** (Mandates and Candidates tabs), the strip at the top of **Mandates**, and the **Productivity trends** block on **The Slate**. All are drawn from your database records; nothing is hard-coded.

## How to read and use them
| You want to… | Do this |
|---|---|
| See which roles, tasks or people are behind a bar, slice or tile | **Just hover** it. The tooltip lists the **role titles** (Mandates tab: company, location, level, priority, status, aging, agency, opened-per-period) or the **names** (Candidates tab; and, on The Slate, the **tasks** behind each Effort mix slice and each day). Titles only, at most 10 (then "and N more"). A stacked bar lists the titles of the segment under the pointer |
| See what any number or mark is made of | **Just hover** — no click. Every data-bearing element explains itself in a tooltip: headline tiles (what it counts, the exact dates compared, both values), their trend lines (the value of the period under the pointer), the findings (the numbers they are based on), donut slices, centres and legends, every bar and each part of a stacked bar (the hovered part is highlighted), each column, treemap tile, funnel step and heatmap day, the trend line and its legend, and table rows (full mandate or candidate detail). Tab/keyboard focus shows the same. Line charts: also **← →**, **Esc** to leave. Scrolling hides a tooltip |
| Focus every chart on one thing | Click a slice, bar or tile (a status, priority, level, location, company, source). A gold chip appears above the charts; every other chart follows. Click again, or press **×** on the chip, to release |
| Change the period | Dashboard → **Period** (7 days · 30 days · 3 months · 6 months · 1 year). Daily buckets up to 31 days, weekly up to 26 weeks, then 4-week buckets |
| See what changed | Every headline tile shows ▲/▼ and a % against the **previous period of the same length**. Colour = direction × whether up is good (more rejections is red; more joinings is green). The arrow and the words carry it without colour |
| Read the numbers as a table | Each chart card has a **Table** button (same values, screen-reader friendly) |
| Show or hide a line | Click its name in the legend above the line chart |
| Preview before you have data | Switch on **Preview with sample data** (clearly labelled SAMPLE, in memory only, nothing saved or sent anywhere) |

## What each chart answers
**Mandates tab** — *What stands out* (auto findings) · tiles: **total mandates**, **active mandates**, filled, average time to fill, candidates added, offers, joinings, needs attention · *Flow over time* · *Mandate health* (donut) · *Priority × status* · *Hiring level* · *Where the work is* (treemap: size = how many, colour = how old; toggle open mandates / candidates) · *Location league* · *Company-wise* · *Requirement aging* (by company / location / level / agency / mandate) · *Conversion funnel* (flags the biggest leak) · *Agency-wise delivery* · *Daily activity* · *Critical attention* · *Joining tracker*.
**Candidates tab** — findings · tiles: candidates, added, in process, selections, offers, joinings, rejections, drop-outs · *Candidate movement over time* · *Status mix* · *Source mix* · *Pipeline by stage* · *Conversion funnel* · *Source quality* (share of candidates vs share of those who joined) · *Where candidates are based* · *Mandate-wise* · *Company-wise* · *Rejections & drop-outs* (separate events, with reasons) · *Daily candidate activity* · *Upcoming joiners*.
**Mandates page** — status donut, open mandates by location, new mandates per week; clicking filters the list below.
**The Slate** — opened from the **Dashboard** button (or the edge tab on the right) as a panel that slides in over the page, so your tasks are always the first thing you see. Completion rate and tasks completed vs the previous period, planned vs completed per day, effort mix by difficulty, estimated vs scheduled time (kept separate, as designed), 13-week consistency calendar. Hover **Effort mix** (pie or legend) to see the tasks completed at that difficulty, with dates; a repeating task appears once with how many times. Hover a day, a week bar, or a calendar square to see the tasks of that day.

## Rules behind the numbers
- **Opened** = the mandate's received date (else the day it was created). **Filled / cancelled** = the day it closed. **Offers, joinings, selections, rejections, drop-outs** = the day the status history records the change. **Time to fill** = work-start date → close date, for mandates filled in the period.
- **Funnel** = "ever reached": a candidate counts at every funnel stage up to the furthest one they have been in (history + current stage). It is computed from the status history in the browser, so it follows the focus chips.
- **Total mandates** = every mandate you have (open or closed; a mandate with a received date after today is still counted). Its ▲/▼ compares today with the count at the start of the period. **Active mandates** = only those in the healthy *Active* state (open, recent activity, not on hold, not past target close) — always ≤ the total; the tile shows how the difference splits (inactive, on hold, overdue, closed) and matches the *Mandate health* donut. A ▲/▼ pill is shown only when there is an earlier value to compare with (no "New" pill).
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

## Hover tooltips — how they work (and how to keep them complete)
- One tooltip layer for the whole app (`TipLayer` in the shell, `src/ui/viz/parts.tsx`) draws above everything at the pointer, flips to stay on screen, and hides on scroll, `Esc`, or if the element it belongs to disappears. Content is React nodes, so names from your data are always escaped.
- Any element can opt in with `tipProps(() => <TipBody …/>)` (hover **and** keyboard focus); charts and `StatTile`/`Kpi` take it as a prop. Findings carry an `evidence` list in `src/domain/dash.ts`.
- **Guard rail:** the E2E tests *hovering anything that carries data…* and *tooltips carry the real numbers…* hover every kind of mark on both tabs (tiles, sparklines, findings, donut slices/legends/centres, bar rows and segments, columns and single bars, treemap, funnel, heatmap, trend legend, table rows) with **no clicks** and fail if a tooltip is missing or empty. A new chart type must be added there.

## The names behind a number — how it works
- Every chart row, slice, column, tile and trend point can carry a list of **names**: `NameItem { text, sub? }` (`src/domain/dash.ts`: `mandateNames`, `candidateNames`, `withStackNames`, `eventNames`; `src/domain/slateStats.ts`: `taskNames`). The chart components take it as `items` and draw it with `TipList` (`src/ui/viz/parts.tsx`).
- The lists are built from the **same rows and rules as the counts**, and unit-tested to match them exactly (`src/domain/names.test.ts`): a bar showing 4 always lists 4 titles; the folded "Other" bar lists everything not shown by name; a reopened tick is never listed.
- Roles are ordered most urgent first, then A–Z; people A–Z. The company is shown as a muted note only where a chart mixes companies.
- A new chart should pass `items` — the E2E test *hovering a bar, slice or tile lists the role titles behind it* and *hovering Effort mix names the tasks* guard this.
