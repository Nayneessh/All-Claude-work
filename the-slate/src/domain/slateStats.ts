import { addDays, diffDays, fmtDateShort, type DateStr } from '../lib/time';
import { DIFFICULTIES, type Task, type TaskDone, type TaskOverride } from './types';
import { expandOccurrences, isDone, occurrencesBetween, progressFor, type Occurrence } from './recurrence';

/** One line in a hover list: a task's name and a muted note. */
export interface TaskName { text: string; sub?: string }
const DIFF_LABEL = (v: string) => DIFFICULTIES.find((d) => d.value === v)?.label ?? v;
/**
 * The tasks behind a number, by name. A task that occurs several times (a daily task) is listed once with how many times;
 * a task that occurs once shows its date. Most frequent first, then A–Z.
 */
export function taskNames(occ: Occurrence[], note: 'date' | 'difficulty' | 'state' = 'date'): TaskName[] {
  const by = new Map<string, { o: Occurrence; n: number }>();
  for (const o of occ) { const e = by.get(o.task.id); if (e) e.n++; else by.set(o.task.id, { o, n: 1 }); }
  return [...by.values()].sort((a, b) => b.n - a.n || a.o.task.title.localeCompare(b.o.task.title)).map(({ o, n }) => ({
    text: o.task.title,
    sub: n > 1 ? `${n} times` : note === 'difficulty' ? DIFF_LABEL(o.task.difficulty) : note === 'state' ? (o.done ? 'done' : 'to do') : fmtDateShort(o.day),
  }));
}

export interface SlateStats {
  todayTotal: number; todayDone: number; todayPending: number; completionPct: number; overdue: number; upcoming: number;
  focusPending: number; estMinutes: number; scheduledMinutes: number; pointsToday: number; pointsWeek: number;
  week: { day: DateStr; total: number; done: number; pct: number; /** every task planned that day, with whether it is done */ items: TaskName[] }[];
  recurring: { id: string; title: string; occurrences: number; done: number; pct: number }[];
  todayList: Occurrence[];
}
const points = (t: Task) => DIFFICULTIES.find((d) => d.value === t.difficulty)?.points ?? t.xp;

/** Everything on the Slate dashboard, from the task, override and completion tables. */
export function slateStats(allTasks: Task[], overrides: TaskOverride[], done: TaskDone[], today: DateStr, weekStartsOn: 0 | 1 = 1): SlateStats {
  const live = allTasks.filter((t) => !t.archived_at);
  const top = live.filter((t) => !t.parent_id);
  const todayList = expandOccurrences(top, overrides, done, today, today);
  const todayDone = todayList.filter((o) => o.done).length;
  const wkStart = addDays(today, -((new Date(today + 'T00:00:00Z').getUTCDay() - weekStartsOn + 7) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(wkStart, i); const occ = expandOccurrences(top, overrides, done, day, day); const d = occ.filter((o) => o.done).length;
    return { day, total: occ.length, done: d, pct: occ.length ? Math.round((d / occ.length) * 100) : 0, items: taskNames(occ, 'state') };
  });
  const overdue = top.filter((t) => t.repeat === 'once' && t.start_date < today && !isDone(done, t.id, t.start_date)).length;
  const upcoming = expandOccurrences(top, overrides, done, addDays(today, 1), addDays(today, 7)).filter((o) => !o.done).length;
  const doneToday = done.filter((d) => !d.undone_at && d.day === today);
  const weekDone = done.filter((d) => !d.undone_at && d.day >= wkStart && d.day <= today);
  const byId = new Map(live.map((t) => [t.id, t]));
  const pts = (rows: TaskDone[]) => rows.reduce((s, r) => s + (byId.has(r.task_id) ? points(byId.get(r.task_id)!) : 0), 0);
  const recurring = top.filter((t) => t.repeat !== 'once').map((t) => {
    const from = addDays(today, -13); const occs = occurrencesBetween(t, from < t.start_date ? t.start_date : from, today);
    const d = occs.filter((x) => isDone(done, t.id, x)).length;
    return { id: t.id, title: t.title, occurrences: occs.length, done: d, pct: occs.length ? Math.round((d / occs.length) * 100) : 0 };
  }).filter((r) => r.occurrences > 0).sort((a, b) => a.pct - b.pct);
  return {
    todayTotal: todayList.length, todayDone, todayPending: todayList.length - todayDone,
    completionPct: todayList.length ? Math.round((todayDone / todayList.length) * 100) : 0, overdue, upcoming,
    focusPending: todayList.filter((o) => !o.done && (o.task.difficulty === 'focus' || o.task.difficulty === 'extra_focus')).length,
    estMinutes: todayList.reduce((s, o) => s + o.estMinutes, 0), scheduledMinutes: todayList.reduce((s, o) => s + o.minutes, 0),
    pointsToday: pts(doneToday), pointsWeek: pts(weekDone), week, recurring, todayList,
  };
}
export { progressFor, diffDays };

// ------------------------------------------------------------------------------------------------ trends
export interface TrendDay { day: DateStr; planned: number; done: number; pct: number; minutesDone: number; estDone: number; points: number; /** names of the tasks planned / completed that day */ plannedNames: TaskName[]; doneNames: TaskName[] }
export interface SlateTrend {
  days: TrendDay[]; planned: number; done: number; pct: number; prevPct: number | null; prevDone: number; points: number;
  byDifficulty: { key: string; label: string; value: number; /** the tasks completed at this difficulty in the period */ items: TaskName[] }[]; /** every task completed in the period */ doneNames: TaskName[]; /** completions per day, for a consistency calendar */ heat: { day: DateStr; kind: string; n: number }[];
}
/**
 * How the last `days` days went (and the `days` before, for comparison): what was planned, what got done, how much effort,
 * and how the real scheduled time compared with the original estimate. Skips days in the future.
 */
export function slateTrend(allTasks: Task[], overrides: TaskOverride[], done: TaskDone[], today: DateStr, days = 30): SlateTrend {
  const top = allTasks.filter((t) => !t.archived_at && !t.parent_id); const from = addDays(today, -(days * 2 - 1));
  const occ = expandOccurrences(top, overrides, done, from, today); const by = new Map<DateStr, typeof occ>();
  for (const o of occ) by.set(o.day, [...(by.get(o.day) ?? []), o]);
  const row = (day: DateStr): TrendDay => {
    const xs = by.get(day) ?? []; const d = xs.filter((o) => o.done);
    return { day, planned: xs.length, done: d.length, pct: xs.length ? Math.round((d.length / xs.length) * 100) : 0, minutesDone: d.reduce((s, o) => s + o.minutes, 0), estDone: d.reduce((s, o) => s + o.estMinutes, 0), points: d.reduce((s, o) => s + points(o.task), 0), plannedNames: taskNames(xs, 'state'), doneNames: taskNames(d, 'difficulty') };
  };
  const all = Array.from({ length: days * 2 }, (_, i) => row(addDays(from, i))); const cur = all.slice(days); const prev = all.slice(0, days);
  const sum = (xs: TrendDay[], k: 'planned' | 'done' | 'points') => xs.reduce((s, x) => s + x[k], 0);
  const planned = sum(cur, 'planned'); const dn = sum(cur, 'done'); const pPlanned = sum(prev, 'planned'); const pDone = sum(prev, 'done');
  const curDone = occ.filter((o) => o.done && o.day > addDays(today, -days));
  const diff = DIFFICULTIES.map((d) => { const mine = curDone.filter((o) => o.task.difficulty === d.value); return { key: d.value as string, label: d.label, value: mine.length, items: taskNames(mine, 'date') }; });
  return {
    days: cur, planned, done: dn, pct: planned ? Math.round((dn / planned) * 100) : 0, prevPct: pPlanned ? Math.round((pDone / pPlanned) * 100) : null, prevDone: pDone, points: sum(cur, 'points'),
    byDifficulty: diff, doneNames: taskNames(curDone, 'difficulty'), heat: all.filter((d) => d.done > 0).map((d) => ({ day: d.day, kind: 'done', n: d.done })),
  };
}
