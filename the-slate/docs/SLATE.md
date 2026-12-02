# The Slate — how the screen works

## Layout
- **Opens on your tasks** (the List view, or whichever of List/Calendar you used last — remembered in this browser only). The dashboard is **not** on the page; open it with the **Dashboard** button (it shows *done/total today*) or the **Dashboard** edge tab on the right. It slides in over the page; **Esc**, **✕** or a click outside closes it.
- Quick-add box on top; **Detailed task** opens the full form; **Paste a list** adds many tasks at once.
- The **Dashboard** button is the same on every page — see `docs/DASHBOARDS.md`.
- **Delete** is in the task editor beside *Archive* (`docs/DELETE.md`).

## Adding many tasks at once
**Paste a list** into the quick-add box (or press **Paste a list**) and the *Add many tasks* dialog opens with **one task per line**, previewed live. Bullets, numbers and checkboxes (`1.`, `2)`, `-`, `•`, `- [ ]`) are removed; blank lines and headings with no task are skipped (and counted). Times and dates in a line are understood as in quick-add (*"Call Rahul tomorrow at 4 PM"*). **Enter** (or **Add N tasks**) creates them all in one request; **Shift+Enter** is a new line. Up to 200 per paste; titles are cut at 200 characters. A single pasted line is just a normal quick-add. Code: `src/domain/taskList.ts` (+23 tests), `AddManyTasks.tsx`.

## Ticking a task done
| Where | How |
|---|---|
| List view | the checkbox on the row |
| Calendar — week/day grid, the *All day* strip, month chips | the **round tick** on the event or chip (it never starts a drag). **Space** on a focused event ticks it |
| Task editor | **This task / This day only → Mark as done** |
All of them share one instant state: the tick shows at once everywhere (list, calendar, editor, dashboard), a failure rolls back only that row with the reason, and **unticking never deletes** — the completion record is kept with an *undone* time.

## Changing a task's date
| You want to… | Do this |
|---|---|
| Move a task to another day | **Week view:** drag it sideways onto another day (the time stays). **Month view:** drag its chip onto another day. **Anywhere:** open it → **Move to** → pick a date (or **Today / Tomorrow / In a week**) → **Move** |
| Move **one day** of a repeating task | Open that day → **This day only → Move to**. Only that day moves; the series stays. A start time is needed (an all-day occurrence can't be pinned to a time-less slot — the panel says so). Drag does the same |
| Shift a whole repeating series | Change **Starts on** in the form below |
| Move a finished one-off task | Its tick travels with it to the new date |
Sub-tasks follow their parent's date (open the parent to move them). Moving never touches the original *estimate*; the calendar block length is stored separately, and a reminder moves with the task.

## Fixed in this release (for the record)
- **Dragging across days lost the drop.** The event is re-created inside the next day's column mid-drag, which dropped the browser's pointer capture, so the move silently never saved. Capture now sits on the stable calendar grid.
- **The date header overlapped the *All day* strip** (a `sticky` rule inside a clipped box pushed it down), hiding all-day tasks. Removed.
- **Completed task rows were 3.4:1** (grey title *and* 72% opacity). Now ≈6–7:1 with the strike-through kept.

## Tests
`e2e/slate.spec.ts`: *opens on your tasks…*, *tasks are ticked done straight from the calendar…*, *dragging a task to another day changes its date…*, *"Move to" changes the date of a one-off, moves a single day of a recurring task, and can tick it done*, *hovering Effort mix names the tasks*; plus the readability audit now covers the dashboard panel, the calendar and the editor.
