import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAction, useSettings } from '../../data/hooks';
import { parseQuickTask } from '../../domain/quickTask';
import { slateStats } from '../../domain/slateStats';
import type { Task } from '../../domain/types';
import type { DateStr } from '../../lib/time';
import { fmtTime } from '../../lib/time';
import { Icon, Loading, ErrorBox, Seg } from '../../ui/kit';
import { Modal } from '../../ui/Modal';
import { CalendarView } from './CalendarView';
import { SlateDashboard } from './SlateDashboard';
import { TaskForm, type TaskPreset } from './TaskForm';
import { TaskList } from './TaskList';
import { useDoneToggle, useSlateData, type OccRef } from './useSlate';
import { useToast } from '../../ui/Toast';

type Tab = 'list' | 'calendar';
const VIEW_KEY = 'slate.view';
/** Opens on the view you used last (the task list the first time). Browser storage is only a convenience — the page works without it. */
const savedView = (): Tab => { try { return localStorage.getItem(VIEW_KEY) === 'calendar' ? 'calendar' : 'list'; } catch { return 'list'; } };

export default function SlatePage() {
  const { settings } = useSettings(); const qc = useQueryClient(); const toast = useToast(); const { run, busy } = useAction();
  const [range, setRange] = useState<{ from?: DateStr; to?: DateStr }>({});
  const d = useSlateData(range.from, range.to);
  const { done, toggle } = useDoneToggle(d.done); // one instant-tick state shared by the list, the calendar, the editor and the dashboard
  const [tab, setTabState] = useState<Tab>(savedView); const [text, setText] = useState('');
  const setTab = (t: Tab) => { setTabState(t); try { localStorage.setItem(VIEW_KEY, t); } catch { /* storage unavailable: nothing is lost */ } };
  const [form, setForm] = useState<null | { task?: Task; preset?: TaskPreset; occ?: OccRef }>(null);
  const [dash, setDash] = useState(false); // the dashboard is opened on request, never in the way of the tasks
  const today = useMemo(() => slateStats(d.tasks, d.overrides, done, d.today, settings.weekStartsOn), [d.tasks, d.overrides, done, d.today, settings.weekStartsOn]);

  async function quickAdd() {
    const v = text.trim(); if (!v) return;
    const q = parseQuickTask(v, d.today);
    const ok = await run(() => api.saveTask({ title: q.title, start_date: q.start_date, due_time: q.due_time, repeat: q.repeat, rec_days: q.rec_days, est_minutes: q.est_minutes ?? 30, reminder_time: q.reminder_time,
      followup_minutes: q.reminder_time ? settings.defaultFollowupMinutes : null } as never), { invalidate: [['slate']] });
    if (ok) { setText(''); toast.ok(`Added “${q.title}”${q.due_time ? ` · ${fmtTime(q.due_time)}` : ''}${q.start_date !== d.today ? ` · ${q.start_date}` : ''}${q.repeat !== 'once' ? ' · repeats' : ''}`); }
  }
  const edit = (task: Task, occ?: OccRef) => setForm({ task, occ });
  return (
    <div className="stack">
      <div className="row wrap"><h1>The Slate</h1><span className="muted">your day, in order</span>
        <div className="right row">
          <button className="btn dash-btn" onClick={() => setDash(true)} aria-haspopup="dialog" aria-expanded={dash} title="Open the productivity dashboard">
            <Icon n="dashboard" size={15} /> Dashboard{!d.loading && !d.error && today.todayTotal > 0 && <span className="dash-btn-sub">{today.todayDone}/{today.todayTotal} today</span>}
          </button>
          <button className="btn primary" onClick={() => setForm({})}><Icon n="plus" size={15} /> Detailed task</button></div></div>
      <form className="quick" onSubmit={(e) => { e.preventDefault(); quickAdd(); }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a task and press Enter — e.g. Complete the Infinx market mapping by 4 PM" aria-label="Add a task" maxLength={300} />
        <button className="btn primary" type="submit" disabled={busy || !text.trim()} style={{ height: 46 }}>Add</button>
      </form>
      {d.loading && <Loading />}{d.error && <ErrorBox error={d.error} retry={d.refetch} />}
      {!d.loading && !d.error && <>
        <div className="row"><Seg value={tab} onChange={setTab} options={[{ value: 'list', label: <><Icon n="list" size={15} /> List view</> }, { value: 'calendar', label: <><Icon n="cal" size={15} /> Calendar view</> }]} /></div>
        {tab === 'list'
          ? <TaskList tasks={d.tasks} done={done} overrides={d.overrides} today={d.today} toggle={toggle} onEdit={edit} onAdd={(p) => setForm({ preset: p })} />
          : <CalendarView tasks={d.tasks} done={done} overrides={d.overrides} today={d.today} toggle={toggle} onEdit={edit} onCreate={(p) => setForm({ preset: p })} onRange={(from, to) => setRange((r) => (r.from === from && r.to === to ? r : { from, to }))} />}
      </>}
      {!dash && !d.loading && !d.error && <button className="dash-tab" onClick={() => setDash(true)} aria-label="Open the dashboard" title="Open the dashboard"><span>Dashboard</span><Icon n="chev" size={14} /></button>}
      {dash && <Modal drawer wide title="Slate dashboard" onClose={() => setDash(false)}><SlateDashboard tasks={d.tasks} overrides={d.overrides} done={done} today={d.today} weekStartsOn={settings.weekStartsOn} /></Modal>}
      {form && <TaskForm task={form.task} preset={form.preset} occ={form.occ} onToggleDone={toggle} tasks={d.tasks} today={d.today} onClose={() => setForm(null)} onSaved={() => { setForm(null); qc.invalidateQueries({ queryKey: ['slate'] }); }} />}
    </div>
  );
}
