# Searching, filtering and sorting every list

Every list in the app that can grow long can now be searched, filtered and sorted. **Nothing about the data or how anything is worked out changed** — these controls only change the order and the selection of rows that are already on the screen, and every list opens in exactly the order it always had.

| Where | Search | Filters | Sort |
|---|---|---|---|
| **A mandate → Candidates** (the example from the brief) | name, company, designation, place | stage · status (incl. "still in the process") · source · fit (strong / good / possible / weak / not scored) | **Best fit first** (the default once anyone is scored: people still in the process first, then those who left on their own, then those turned down — each by fit) · fit score · name · current company · stage (in pipeline order) · status (furthest on first) · source · last updated · date added · joining date · order added. **Direction button** reverses it; every column heading also sorts (click again to reverse, a third time to go back) |
| **Mandate → Activity** and **Comments** | words | kind of activity | newest / oldest first |
| **Talent Pool** | name, company, designation, mandate, location | mandate · status · stage · source · location (as before) | default order · last updated · date added · name · company · designation · location · source · **fit for the chosen mandate** (offered once a mandate is chosen); direction button |
| **Mandates** | title, company, location, consultant | status view · priority · company · location · consultant · status (as before) | the existing ones, plus **oldest · title A–Z · company A–Z · location A–Z** |
| **The Slate → list view** (Today, Upcoming, Overdue, All, Completed) | words in the title, category or notes | effort (easy / moderate / focus / extra focus) · category | time (default) · hardest first · easiest first · title A–Z / Z–A · shortest / longest first |
| **Dashboard** — *Critical attention* and the *joining* tables | — | (the charts already filter when you click them) | click a column heading: mandate, priority, days open, idle, candidates · candidate, company, designation, mandate, joining date, status, alert |
| **Settings → Agencies & consultants** | name, contact, e-mail, phone | type · active / inactive | name · type · contact · status |
| **Settings → Data & security → audit log** | words | table · action | when · table · action |

## Rules that hold everywhere
- **Empty values always go last**, whichever way you sort (a candidate with no source is not "the smallest source"). Ties keep the order the page already had.
- Words you type must **all** appear somewhere in the row, in any order, in any capitals.
- **Clear filters** appears as soon as a filter is on; the count says *Showing 3 of 8 candidates*. If the filters hide everyone, the list says so and offers to clear them.
- On the Talent Pool the choices live in the address (`?sort=name&dir=desc`), like its filters, so a sorted view can be bookmarked; the other lists keep their choices while you are on the page.

## Talent Pool — one thing to know
The Talent Pool list is read from the database in pages and its order is fixed there. To sort it any other way the app reads **all** matches (200 at a time, up to 2,000) and sorts them on your device; the default order is still the quick paged read. Nothing in the database changed. For a pool above 2,000 people, narrow with a filter first.

## Not given controls (and why)
Lists of one to five items — a candidate's mandates, a mandate's workflow steps, the option lists in *Lists & stages*, the backup history — would only be harder to use with a bar on top.

## How it is built
`src/domain/listSort.ts` (pure: natural-order sort with blanks last, header-click cycle, word search, and the candidate filters / sorts / pipeline and status orders; 10 tests) · `src/ui/ListControls.tsx` (`ListBar` and `SortTh`, used by every list above) · the page files. Mandate sorts are in `src/domain/mandateFilters.ts` (4 more tests).
