import { useMemo, useState } from 'react';
import { descendants, expandOccurrences, isDone, progressFor, type Occurrence } from '../../domain/recurrence';
import { DIFFICULTIES, type Task, type TaskDone, type TaskOverride } from '../../domain/types';
import { sortRows, textMatches, type Accessor, type SortState } from '../../domain/listSort';
import { ListBar } from '../../ui/ListControls';
import { addDays, dayName, dow, fmtDateShort, fmtDuration, fmtTime, type DateStr } from '../../lib/time';
import { Chip, Empty, Icon, Progress, Seg } from '../../ui/kit';
import { DIFF_COLOR, type OccRef, type ToggleDone } from './useSlate';

type View = 'today' | 'upcoming' | 'overdue' | 'all' | 'done';
const repeatLabel = (t: Task) => t.repeat === 'once' ? '' : t.repeat === 'daily' ? 'Every day' : t.repeat === 'weekdays' ? 'Mon–Fri' : `${(t.rec_days ?? []).map((d) => dayName(d)).join(' ')}${t.rec_every_weeks > 1 ? ` · every ${t.rec_every_weeks}w` : ''}`;

export function TaskList({ tasks, done, overrides, today, toggle, onEdit, onAdd }: { tasks: Task[]; done: TaskDone[]; overrides: TaskOverride[]; today: DateStr; toggle: ToggleDone; onEdit: (t: Task, occ?: OccRef) => void; onAdd: (preset: { parent_id?: string; title?: string }) => void }) {
  const [view, setView] = useState<View>('today');
  const top = useMemo(() => tasks.filter((t) => !t.parent_id), [tasks]);
  const occ = (from: DateStr, to: DateStr) => expandOccurrences(top, overrides, done, from, to);
  const todayOcc = useMemo(() => occ(today, today), [top, overrides, done, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const upcoming = useMemo(() => occ(addDays(today, 1), addDays(today, 14)), [top, overrides, done, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const overdue = useMemo(() => top.filter((t) => t.repeat === 'once' && t.start_date < today && !isDone(done, t.id, t.start_date)).sort((a, b) => a.start_date.localeCompare(b.start_date)), [top, done, today]);
  const recentDone = useMemo(() => done.filter((d) => !d.undone_at && d.day >= addDays(today, -7)).sort((a, b) => b.completed_at.localeCompare(a.completed_at)), [done, today]);
  const counts = { today: todayOcc.filter((o) => !o.done).length, upcoming: upcoming.length, overdue: overdue.length };

  // Find and order what the list shows (search words, effort, category; sort by time, effort, title or length). With nothing chosen the list is exactly as before.
  const [fq, setFq] = useState(''); const [fd, setFd] = useState(''); const [fc, setFc] = useState(''); const [ts, setTs] = useState('time');
  const rank: Record<string, number> = Object.fromEntries(DIFFICULTIES.map((d, i) => [d.value, i]));
  const SORT_OF: Record<string, SortState<'effort' | 'title' | 'minutes'>> = { effort_desc: { key: 'effort', dir: 'desc' }, effort_asc: { key: 'effort', dir: 'asc' }, title_asc: { key: 'title', dir: 'asc' }, title_desc: { key: 'title', dir: 'desc' }, short: { key: 'minutes', dir: 'asc' }, long: { key: 'minutes', dir: 'desc' } };
  const keep = (t: Task) => (!fd || t.difficulty === fd) && (!fc || t.category === fc) && textMatches([t.title, t.category, t.notes], fq);
  const refine = <T,>(xs: T[], task: (x: T) => Task, mins: (x: T) => number): T[] => {
    const by: Partial<Record<'effort' | 'title' | 'minutes', Accessor<T>>> = { effort: (x) => rank[task(x).difficulty], title: (x) => task(x).title, minutes: mins };
    return sortRows(xs.filter((x) => keep(task(x))), by, SORT_OF[ts] ?? null);
  };
  const doneTask = (d: TaskDone) => tasks.find((x) => x.id === d.task_id);
  const todayV = refine(todayOcc, (o) => o.task, (o) => o.minutes); const upcomingV = refine(upcoming, (o) => o.task, (o) => o.minutes);
  const overdueV = refine(overdue, (t) => t, (t) => t.sched_minutes ?? t.est_minutes); const allV = refine(top, (t) => t, (t) => t.sched_minutes ?? t.est_minutes);
  const doneV = refine(recentDone.filter((d) => !!doneTask(d)), (d) => doneTask(d)!, (d) => doneTask(d)!.est_minutes);
  const cnt = { today: [todayOcc.length, todayV.length], upcoming: [upcoming.length, upcomingV.length], overdue: [overdue.length, overdueV.length], all: [top.length, allV.length], done: [recentDone.length, doneV.length] }[view];
  const cats = [...new Set(tasks.map((t) => t.category).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b)); const narrowed = !!(fq.trim() || fd || fc);
  const none = <Empty title="No tasks match these filters"><button className="btn sm" onClick={() => { setFq(''); setFd(''); setFc(''); }}>Clear filters</button></Empty>;

  const row = (o: Occurrence) => <TaskRow key={`${o.task.id}|${o.originDay}`} task={o.task} day={o.originDay} shownDay={o.day} start={o.start} minutes={o.minutes} est={o.estMinutes} done={o.done} tasks={tasks} doneRows={done} toggle={toggle} onEdit={onEdit} onAdd={onAdd} today={today} />;

  return (
    <div className="stack">
      <Seg value={view} onChange={setView} options={[{ value: 'today', label: `Today${counts.today ? ` · ${counts.today}` : ''}` }, { value: 'upcoming', label: `Upcoming${counts.upcoming ? ` · ${counts.upcoming}` : ''}` }, { value: 'overdue', label: `Overdue${counts.overdue ? ` · ${counts.overdue}` : ''}` }, { value: 'all', label: 'All tasks' }, { value: 'done', label: 'Completed' }]} />
      {top.length > 0 && <ListBar
        search={{ value: fq, onChange: setFq, placeholder: 'Search tasks…', label: 'Search tasks' }}
        filters={[{ key: 'effort', label: 'Effort', value: fd, onChange: setFd, placeholder: 'Effort: any', options: DIFFICULTIES.map((d) => ({ value: d.value, label: d.label })) }, ...(cats.length ? [{ key: 'cat', label: 'Category', value: fc, onChange: setFc, placeholder: 'Category: any', options: cats }] : [])]}
        sort={{ value: ts, onChange: setTs, label: 'Sort tasks by', options: [{ value: 'time', label: 'Sort: time (default)' }, { value: 'effort_desc', label: 'Sort: hardest first' }, { value: 'effort_asc', label: 'Sort: easiest first' }, { value: 'title_asc', label: 'Sort: title A–Z' }, { value: 'title_desc', label: 'Sort: title Z–A' }, { value: 'short', label: 'Sort: shortest first' }, { value: 'long', label: 'Sort: longest first' }] }}
        count={cnt ? { shown: cnt[1], total: cnt[0], noun: 'task' } : undefined} onClear={narrowed ? () => { setFq(''); setFd(''); setFc(''); } : undefined} />}
      {view === 'today' && (todayOcc.length === 0 ? <Empty title="Nothing scheduled for today">Type a task in the box above.</Empty> : todayV.length === 0 ? none : <div>{[...todayV].sort((a, b) => Number(a.done) - Number(b.done)).map(row)}</div>)}
      {view === 'upcoming' && (upcoming.length === 0 ? <Empty title="Nothing in the next two weeks" /> : upcomingV.length === 0 ? none : <div className="stack">{[...new Set(upcomingV.map((o) => o.day))].map((d) => <div key={d}><div className="lbl" style={{ margin: '4px 0 6px' }}>{dayName(dow(d))} · {fmtDateShort(d)}</div>{upcomingV.filter((o) => o.day === d).map(row)}</div>)}</div>)}
      {view === 'overdue' && (overdue.length === 0 ? <div className="banner good">No overdue tasks. 🎯</div> : overdueV.length === 0 ? none : <div>{overdueV.map((t) => <TaskRow key={t.id} task={t} day={t.start_date} shownDay={t.start_date} start={t.due_time} minutes={t.sched_minutes ?? t.est_minutes} est={t.est_minutes} done={false} tasks={tasks} doneRows={done} toggle={toggle} onEdit={onEdit} onAdd={onAdd} today={today} overdue />)}</div>)}
      {view === 'all' && (top.length === 0 ? <Empty title="No tasks yet" /> : allV.length === 0 ? none : <div>{allV.map((t) => <TaskRow key={t.id} task={t} day={t.repeat === 'once' ? t.start_date : today} shownDay={t.start_date} start={t.due_time} minutes={t.sched_minutes ?? t.est_minutes} est={t.est_minutes} done={isDone(done, t.id, t.repeat === 'once' ? t.start_date : today)} tasks={tasks} doneRows={done} toggle={toggle} onEdit={onEdit} onAdd={onAdd} today={today} series />)}</div>)}
      {view === 'done' && (recentDone.length === 0 ? <Empty title="Nothing completed in the last 7 days" /> : doneV.length === 0 ? none : <div className="stack-s">{doneV.map((d) => { const t = tasks.find((x) => x.id === d.task_id); if (!t) return null; return (
        <div key={`${d.task_id}${d.day}`} className="task done"><div className="task-main"><input className="cb" type="checkbox" checked readOnly onChange={() => toggle(d.task_id, d.day, false)} aria-label={`Reopen ${t.title}`} /><span className="title grow">{t.title}</span><span className="small muted">{fmtDateShort(d.day)}</span><button className="btn xs" onClick={() => toggle(d.task_id, d.day, false)}>Reopen</button></div></div>); })}</div>)}
    </div>
  );
}

function TaskRow({ task, day, shownDay, start, minutes, est, done, tasks, doneRows, toggle, onEdit, onAdd, today, overdue, series }: {
  task: Task; day: DateStr; shownDay: DateStr; start: string | null; minutes: number; est: number; done: boolean; tasks: Task[]; doneRows: TaskDone[]; toggle: ToggleDone;
  onEdit: (t: Task, occ?: OccRef) => void; onAdd: (p: { parent_id?: string }) => void; today: DateStr; overdue?: boolean; series?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const kids = tasks.filter((t) => t.parent_id === task.id);
  const prog = progressFor(tasks, doneRows, task.id, day);
  const moved = shownDay !== day;
  return (
    <div className={`task ${done ? 'done' : ''}`}>
      <div className="task-main">
        <input className="cb" type="checkbox" checked={done} onChange={(e) => toggle(task.id, day, e.target.checked)} aria-label={`${done ? 'Reopen' : 'Complete'} ${task.title}`} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row wrap gap-s"><span className="title">{task.title}</span>{overdue && <Chip tone="red">Overdue · {fmtDateShort(task.start_date)}</Chip>}{series && task.repeat === 'once' && <span className="small muted">{fmtDateShort(task.start_date)}</span>}</div>
          <div className="row wrap gap-s tiny muted"><span title={task.difficulty}><i className="diff" style={{ background: DIFF_COLOR[task.difficulty].bar }} /> {task.difficulty.replace('_', ' ')}</span>
            {start && <span>🕐 {fmtTime(start)}</span>}<span>⏱ {fmtDuration(minutes)}{minutes !== est && <span title="Scheduled on the calendar; estimate kept"> (est. {fmtDuration(est)})</span>}</span>
            {task.repeat !== 'once' && <span>↻ {repeatLabel(task)}</span>}{task.category && <span>#{task.category}</span>}{task.reminder_time && <span>🔔 {fmtTime(task.reminder_time)}</span>}{moved && <span className="gold">moved to {fmtDateShort(shownDay)}</span>}</div>
          {prog.total > 0 && <div className="row" style={{ marginTop: 5, maxWidth: 260 }}><Progress pct={prog.pct} /><span className="tiny muted" style={{ whiteSpace: 'nowrap' }}>{prog.done}/{prog.total}</span></div>}
        </div>
        {(kids.length > 0 || open) && <button className="btn xs ghost" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Toggle sub-tasks"><span style={{ display: 'inline-block', transform: open ? 'rotate(90deg)' : 'none' }}><Icon n="chev" size={14} /></span> {kids.length}</button>}
        <button className="btn xs" onClick={() => { setOpen(true); onAdd({ parent_id: task.id }); }} title="Add a sub-task" aria-label="Add sub-task"><Icon n="plus" size={13} /></button>
        <button className="btn xs" onClick={() => onEdit(task, { originDay: day, day: shownDay, start, minutes, done })} aria-label={`Edit ${task.title}`}><Icon n="edit" size={13} /></button>
      </div>
      {(open || (kids.length > 0 && !done && false)) && kids.length > 0 && <div className="sub-tasks">{kids.map((k) => <SubTask key={k.id} t={k} day={day} tasks={tasks} doneRows={doneRows} toggle={toggle} onEdit={onEdit} onAdd={onAdd} today={today} />)}</div>}
    </div>
  );
}
function SubTask({ t, day, tasks, doneRows, toggle, onEdit, onAdd, today }: { t: Task; day: DateStr; tasks: Task[]; doneRows: TaskDone[]; toggle: ToggleDone; onEdit: (t: Task, occ?: OccRef) => void; onAdd: (p: { parent_id?: string }) => void; today: DateStr }) {
  const d = isDone(doneRows, t.id, day); const kids = tasks.filter((x) => x.parent_id === t.id); const prog = progressFor(tasks, doneRows, t.id, day);
  return (
    <div className={`task ${d ? 'done' : ''}`}>
      <div className="task-main"><input className="cb" type="checkbox" checked={d} onChange={(e) => toggle(t.id, day, e.target.checked)} aria-label={t.title} /><span className="title grow">{t.title}{prog.total > 0 && <span className="tiny muted"> · {prog.done}/{prog.total}</span>}</span>
        <button className="btn xs" onClick={() => onAdd({ parent_id: t.id })} aria-label="Add nested sub-task"><Icon n="plus" size={12} /></button><button className="btn xs" onClick={() => onEdit(t, { originDay: day, day, start: t.due_time, minutes: t.sched_minutes ?? t.est_minutes, done: d })} aria-label="Edit"><Icon n="edit" size={12} /></button></div>
      {kids.length > 0 && <div className="sub-tasks" style={{ paddingLeft: 26 }}>{kids.map((k) => <SubTask key={k.id} t={k} day={day} tasks={tasks} doneRows={doneRows} toggle={toggle} onEdit={onEdit} onAdd={onAdd} today={today} />)}</div>}
    </div>
  );
}
export { descendants };
