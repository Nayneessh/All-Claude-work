import { useMemo, useState } from 'react';
import { slateStats, slateTrend } from '../../domain/slateStats';
import { activityGrid, bucketsFor, countByBucket, DAY_CHART_DAYS, vsLabel } from '../../domain/dash';
import { ChartCard, Columns, Delta, Donut, Heat, StatTile, Trend } from '../../ui/viz';
import type { Task, TaskDone, TaskOverride } from '../../domain/types';
import { dayName, dow, fmtDateShort, fmtDuration, fmtTime, type DateStr } from '../../lib/time';
import { Kpi } from '../../ui/charts';
import { TipBody as TB, TipList, TipRow as TR, tipProps } from '../../ui/viz';
import { Progress, Ring } from '../../ui/kit';

/** Compact productivity dashboard: today, backlog, focus load, time budget and consistency. */
export function SlateDashboard({ tasks, overrides, done, today, weekStartsOn }: { tasks: Task[]; overrides: TaskOverride[]; done: TaskDone[]; today: DateStr; weekStartsOn: 0 | 1 }) {
  const s = useMemo(() => slateStats(tasks, overrides, done, today, weekStartsOn), [tasks, overrides, done, today, weekStartsOn]);
  const pending = s.todayList.filter((o) => !o.done);
  const tipPending = <TB title="Pending today" def="Tasks planned for today that are not ticked yet.">{pending.slice(0, 6).map((o) => <TR key={`${o.task.id}${o.originDay}`} value={o.start ? fmtTime(o.start) : 'any time'} label={o.task.title} />)}{pending.length > 6 && <div className="tip-sub">and {pending.length - 6} more</div>}{pending.length === 0 && <div className="tip-sub">Everything planned for today is done.</div>}</TB>;
  const tipOverdue = <TB title="Overdue" def="One-off tasks whose day has passed and that are still not ticked."><TR value={s.overdue} label="tasks" /></TB>;
  const tipNext = <TB title="Next 7 days" def="Occurrences planned for tomorrow through the next 7 days that are not done."><TR value={s.upcoming} label="tasks" /></TB>;
  const tipFocus = <TB title="Focus tasks left" def="Today's unticked tasks marked Focus or Extra Focus — the ones that need deep work."><TR value={s.focusPending} label="tasks" /></TB>;
  const tipTime = <TB title="Scheduled today" def="Minutes blocked on the calendar for today's tasks. The original estimate is kept separately."><TR value={fmtDuration(s.scheduledMinutes)} label="scheduled" /><TR value={fmtDuration(s.estMinutes)} label="originally estimated" /></TB>;
  const tipPoints = <TB title="Points" def="Easy 5 · Moderate 10 · Focus 20 · Extra Focus 30, earned when a task is ticked."><TR value={s.pointsToday} label="today" /><TR value={s.pointsWeek} label="this week" /></TB>;
  return (
    <>
    <div className="card pad stack">
      <div className="row wrap gap-l">
        <div className="row"><Ring pct={s.completionPct} color="var(--green-2)" /><div><div className="bold">Today</div><div className="small muted">{s.todayDone} of {s.todayTotal} done</div></div></div>
        <div className="kpis grow" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))' }}>
          <Kpi n={s.todayPending} label="Pending today" tone="info" tip={tipPending} /><Kpi n={s.overdue} label="Overdue" tone={s.overdue ? 'red' : 'grey'} tip={tipOverdue} /><Kpi n={s.upcoming} label="Next 7 days" tip={tipNext} />
          <Kpi n={s.focusPending} label="Focus tasks left" tone="amber" tip={tipFocus} /><Kpi n={fmtDuration(s.scheduledMinutes)} label="Scheduled today" tip={tipTime} sub={s.scheduledMinutes !== s.estMinutes ? `estimated ${fmtDuration(s.estMinutes)}` : undefined} /><Kpi n={s.pointsToday} label="Points today" tone="green" tip={tipPoints} sub={`${s.pointsWeek} this week`} />
        </div>
      </div>
      <div className="grid g2">
        <div><div className="lbl" style={{ marginBottom: 6 }}>This week</div>
          <div className="row" style={{ alignItems: 'flex-end', gap: 6, height: 74 }}>{s.week.map((d) => <div key={d.day} className="grow center" tabIndex={0} {...tipProps(() => <TB title={fmtDateShort(d.day)} def={d.day === today ? 'Today' : undefined}><TR value={`${d.done} of ${d.total}`} label="tasks done" sub={d.total ? `${d.pct}%` : undefined} /><TipList heading={d.items.length ? `Tasks (${d.items.length})` : undefined} items={d.items} /></TB>)}>
            <div style={{ height: 52, display: 'flex', alignItems: 'flex-end' }}><div style={{ width: '100%', height: `${d.total ? Math.max(8, d.pct) : 4}%`, background: d.day === today ? 'var(--gold)' : d.pct === 100 ? 'var(--green-2)' : 'var(--surface-3)', borderRadius: '4px 4px 0 0' }} /></div>
            <div className="tiny muted">{dayName(dow(d.day)).slice(0, 2)}</div></div>)}</div></div>
        <div><div className="lbl" style={{ marginBottom: 6 }}>Recurring tasks · last 14 days</div>
          {s.recurring.length === 0 ? <div className="muted small">No recurring tasks yet.</div> : <div className="stack-s">{s.recurring.slice(0, 4).map((r) => <div key={r.id} className="row small" tabIndex={0} {...tipProps(() => <TB title={r.title} def="Recurring task, last 14 days"><TR value={`${r.done} of ${r.occurrences}`} label="occurrences ticked" sub={`${r.pct}%`} /></TB>)}><span className="grow trunc">{r.title}</span><div style={{ width: 90 }}><Progress pct={r.pct} tone={r.pct < 50 ? 'red' : undefined} /></div><b style={{ width: 38, textAlign: 'right' }}>{r.pct}%</b></div>)}</div>}</div>
      </div>
    </div>
    <SlateTrends tasks={tasks} overrides={overrides} done={done} today={today} />
    </>
  );
}

type Period = 'day' | 7 | 30 | 91 | 182 | 364;
const PERIODS: { v: Period; label: string }[] = [{ v: 'day', label: 'Day' }, { v: 7, label: 'Week' }, { v: 30, label: 'Month' }, { v: 91, label: 'Quarter' }, { v: 182, label: '6 months' }, { v: 364, label: '12 months' }];
const DIFF_COLOR: Record<string, string> = { easy: 'var(--viz-6)', moderate: 'var(--viz-2)', focus: 'var(--viz-1)', extra_focus: 'var(--viz-5)' };
/** Productivity over time: planned vs completed per day, how effort splits by difficulty, estimate vs real time, and a consistency calendar. */
function SlateTrends({ tasks, overrides, done, today }: { tasks: Task[]; overrides: TaskOverride[]; done: TaskDone[]; today: DateStr }) {
  // the same periods as the dashboard: a day (numbers for today, charts per day over the fortnight), a week, a month, a quarter, 6 months, 12 months
  const [period, setPeriod] = useState<Period>(30); const days = period === 'day' ? 1 : period; const [hidden, setHidden] = useState<Set<string>>(new Set());
  const t = useMemo(() => slateTrend(tasks, overrides, done, today, days), [tasks, overrides, done, today, days]);
  const tc = useMemo(() => (period === 'day' ? slateTrend(tasks, overrides, done, today, DAY_CHART_DAYS) : t), [period, tasks, overrides, done, today, t]); // the days the chart draws
  const buckets = useMemo(() => bucketsFor(today, period === 'day' ? DAY_CHART_DAYS : days), [today, days, period]);
  /** one point per bucket: the days of the chart added up (a week, or four weeks, for the long periods) */
  const grouped = useMemo(() => buckets.map((b) => { const ds = tc.days.filter((d) => d.day >= b.from && d.day <= b.to); return { planned: ds.reduce((n, d) => n + d.planned, 0), done: ds.reduce((n, d) => n + d.done, 0), plannedNames: ds.flatMap((d) => d.plannedNames), doneNames: ds.flatMap((d) => d.doneNames) }; }), [buckets, tc]);
  const heat = useMemo(() => activityGrid(done.filter((d) => !d.undone_at).map((d) => ({ day: d.day, kind: 'done', n: 1 })), today, 13), [done, today]);
  const week = useMemo(() => slateTrend(tasks, overrides, done, today, 7).days, [tasks, overrides, done, today]);
  // the tasks ticked on each day (for the consistency calendar's hover), by name
  const doneByDay = useMemo(() => {
    const title = new Map(tasks.map((x) => [x.id, x])); const m = new Map<string, { text: string; sub?: string }[]>();
    for (const d of done) { if (d.undone_at) continue; const tk = title.get(d.task_id); if (tk) m.set(d.day, [...(m.get(d.day) ?? []), { text: tk.title, sub: tk.difficulty.replace('_', ' ') }]); }
    return m;
  }, [tasks, done]);
  const series = [{ key: 'planned', label: 'Planned', color: 'var(--viz-1)', values: grouped.map((d) => d.planned) }, { key: 'done', label: 'Completed', color: 'var(--viz-3)', values: grouped.map((d) => d.done) }];
  const empty = t.planned === 0 && t.prevDone === 0; const vs = vsLabel(period === 'day' ? 'day' : period === 7 ? '7d' : period === 30 ? '30d' : period === 91 ? '90d' : period === 182 ? '6m' : '1y', days);
  const cmp = { cur: t.pct, prev: t.prevPct ?? 0, delta: t.prevPct === null ? 0 : t.pct - t.prevPct, pct: t.prevPct === null || t.prevPct === 0 ? null : Math.round(((t.pct - t.prevPct) / t.prevPct) * 100) };
  const doneSeries = countByBucket(done.filter((d) => !d.undone_at).map((d) => d.day), bucketsFor(today, days * 2)); const doneLabels = bucketsFor(today, days * 2).map((b) => b.long);
  return (
    <div className="stack dash-skin" style={{ gap: 12 }}>
      <div className="row wrap"><h2 style={{ fontSize: 14, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--gold-2)' }}>Productivity trends</h2>
        <div className="right"><div className="seg" role="group" aria-label="Period">{PERIODS.map((o) => <button type="button" key={String(o.v)} className={period === o.v ? 'on' : ''} aria-pressed={period === o.v} onClick={() => setPeriod(o.v)}>{o.label}</button>)}</div></div></div>
      <div className="stat-tiles" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
        <StatTile label="Completion rate" value={`${t.pct}%`} tone="green" delta={t.prevPct === null ? undefined : <Delta c={cmp} vs={vs} />} sub={t.prevPct === null ? `${t.done} of ${t.planned} planned` : `${t.done} of ${t.planned} · was ${t.prevPct}% before`}
          tip={<TB title="Completion rate" def="Tasks ticked as a share of tasks planned, over the period."><TR value={`${t.done} of ${t.planned}`} label={`this period · last ${vs}`} sub={`${t.pct}%`} /><TR value={t.prevPct === null ? 'nothing planned' : `${t.prevPct}%`} label="previous period" /></TB>} />
        <StatTile label="Tasks completed" value={t.done} tone="gold" spark={doneSeries} split={Math.floor(doneSeries.length / 2)} sparkLabels={doneLabels} sub={`${t.prevDone} in the previous ${vs}`}
          tip={<TB title="Tasks completed" def="Occurrences you ticked in the period."><TR value={t.done} label={`this period · last ${vs}`} /><TR value={t.prevDone} label="previous period" /><TipList heading={t.doneNames.length ? `Completed (${t.doneNames.length})` : undefined} items={t.doneNames} /></TB>} />
        <StatTile label="Points earned" value={t.points} tone="blue" sub={`from ${t.done} completed tasks`}
          tip={<TB title="Points earned" def="Easy 5 · Moderate 10 · Focus 20 · Extra Focus 30."><TR value={t.points} label="in this period" />{t.byDifficulty.filter((x) => x.value > 0).map((x) => <TR key={x.key} color={DIFF_COLOR[x.key]} value={x.value} label={`${x.label} tasks`} />)}</TB>} />
      </div>
      <div className="viz-grid">
        <div className="c12"><ChartCard title="Planned vs completed" sub={`${days > 31 ? (days > 182 ? 'per 4 weeks' : 'per week') : 'per day'} · ${period === 'day' ? 'the 14 days up to today' : `last ${vs}`}`} wide empty={empty} emptyText="No tasks yet — add one above and your trend will appear here." table={{ head: ['Day', 'Planned', 'Completed', 'Rate'], rows: grouped.map((d, i) => [buckets[i].long, d.planned, d.done, `${d.planned ? Math.round((100 * d.done) / d.planned) : 0}%`]) }}>
          <Trend buckets={buckets} series={series} hidden={hidden} onToggle={(k) => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; })} ariaLabel="Tasks planned and completed over time" height={220} itemsLabel="Tasks" itemsAt={(k, i) => (k === 'planned' ? grouped[i]?.plannedNames : grouped[i]?.doneNames)} /></ChartCard></div>
        <div className="c4"><ChartCard title="Effort mix" sub={`completed tasks by difficulty · last ${vs}`} empty={t.byDifficulty.every((x) => x.value === 0)} emptyText="Nothing completed in this period." table={{ head: ['Difficulty', 'Completed'], rows: t.byDifficulty.map((x) => [x.label, x.value]) }}>
          <Donut itemsLabel="Completed tasks" data={t.byDifficulty.map((x) => ({ key: x.key, label: x.label, value: x.value, color: DIFF_COLOR[x.key], items: x.items }))} centerLabel="completed" ariaLabel="Completed tasks by difficulty" /></ChartCard></div>
        <div className="c4"><ChartCard title="Estimate vs real time" sub="last 7 days · minutes on tasks you completed" empty={week.every((d) => d.done === 0)} emptyText="Complete a task to compare." table={{ head: ['Day', 'Estimated (min)', 'Scheduled (min)'], rows: week.map((d) => [fmtDateShort(d.day), d.estDone, d.minutesDone]) }}>
          <Columns ariaLabel="Estimated and scheduled minutes per day" itemsLabel="Completed" series={[{ key: 'est', label: 'Estimated', color: 'var(--viz-2)' }, { key: 'real', label: 'Scheduled', color: 'var(--viz-1)' }]} cats={week.map((d) => ({ key: d.day, label: dayName(dow(d.day)).slice(0, 3), items: d.doneNames, values: { est: d.estDone, real: d.minutesDone } }))} height={200} /></ChartCard></div>
        <div className="c4"><ChartCard title="Consistency" sub="completions per day · last 13 weeks" empty={heat.every((w) => w.cells.every((c) => c.n === 0))} emptyText="Nothing completed yet." table={{ head: ['Week starting', 'Completed'], rows: heat.map((w) => [fmtDateShort(w.start), w.cells.reduce((a, c) => a + c.n, 0)]) }}>
          <Heat weeks={heat} ariaLabel="Tasks completed per day" unit="completed" itemsLabel="Tasks" itemsAt={(day) => doneByDay.get(day)} /></ChartCard></div>
      </div>
    </div>
  );
}
