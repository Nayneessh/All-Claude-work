import { useMemo, useState } from 'react';
import { api } from '../../data/api';
import { useAction, useSettings } from '../../data/hooks';
import { planTasks } from '../../domain/taskList';
import { DIFFICULTIES } from '../../domain/types';
import { DIFF_COLOR } from './useSlate';
import type { DateStr } from '../../lib/time';
import { dayName, dow, fmtDateShort, fmtTime } from '../../lib/time';
import { Chip, TextArea } from '../../ui/kit';
import { Modal } from '../../ui/Modal';

const pointsOf = (d: string | null) => DIFFICULTIES.find((x) => x.value === (d ?? 'moderate'))?.points ?? 10;
const WHY: Record<string, string> = { empty: 'only a list marker', heading: 'looks like a heading', 'no title': 'only a date or time', 'too many': 'over the 200-task limit' };

/** Paste or type a list — one task per line — check the preview, and add them all at once. */
export function AddManyTasks({ initialText, today, onClose, onDone }: { initialText: string; today: DateStr; onClose: () => void; onDone: (n: number) => void }) {
  const { settings } = useSettings(); const { run, busy } = useAction(); const [text, setText] = useState(initialText);
  const plan = useMemo(() => planTasks(text, today), [text, today]); const n = plan.tasks.length;
  async function save() {
    if (!n || busy) return;
    const count = await run(() => api.saveTasks(plan.tasks.map((t) => ({ title: t.title, start_date: t.start_date, due_time: t.due_time, repeat: t.repeat, rec_days: t.rec_days, est_minutes: t.est_minutes ?? 30, reminder_time: t.reminder_time,
      difficulty: t.difficulty ?? 'moderate', xp: pointsOf(t.difficulty), followup_minutes: t.reminder_time ? settings.defaultFollowupMinutes : null }))), { invalidate: [['slate']], success: undefined });
    if (count) onDone(count);
  }
  return (
    <Modal wide title="Add many tasks" dirty={text.trim() !== initialText.trim()} onClose={onClose}
      footer={<><span className="tiny muted" style={{ marginRight: 'auto' }}><span className="kbd">Enter</span> add all · <span className="kbd">Shift</span>+<span className="kbd">Enter</span> new line</span>
        <button className="btn" onClick={onClose} type="button">Cancel</button><button className="btn primary" onClick={save} disabled={busy || !n} type="button">{busy ? <span className="spinner" /> : n ? `Add ${n} task${n === 1 ? '' : 's'}` : 'Add tasks'}</button></>}>
      <div className="stack">
        <div className="dim small">One task per line — paste a list from Word, Notion, Excel, e-mail or WhatsApp. Bullets and numbers are removed. Times and dates in a line are understood (“Call Rahul tomorrow at 4 PM”). Write <b>easy</b>, <b>moderate</b>, <b>focus</b> or <b>extra focus</b> at the start or end of a line to set its effort and points (5 · 10 · 20 · 30).</div>
        <TextArea autoFocus rows={7} value={text} aria-label="Tasks, one per line" onChange={(e) => setText(e.target.value)} placeholder={'1. Call Rahul Sharma tomorrow at 4 PM\n2. Send the JD to Infinx by Friday\n- Review 3 CVs'}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} />
        <div role="status" aria-live="polite" className="small"><b>{n}</b> task{n === 1 ? '' : 's'} will be added{plan.skipped.length > 0 && <span className="muted"> · {plan.skipped.length} line{plan.skipped.length === 1 ? '' : 's'} skipped</span>}</div>
        {n > 0 && <div className="many-list" aria-label="Preview">{plan.tasks.map((t, i) => (
          <div key={i} className="many-row"><span className="many-n">{i + 1}</span><span className="grow trunc" title={t.title}>{t.title}</span>
            <span className="row gap-s">{t.start_date !== today && <Chip>{dayName(dow(t.start_date)).slice(0, 3)} {fmtDateShort(t.start_date)}</Chip>}{t.due_time && <Chip tone="gold">{fmtTime(t.due_time)}</Chip>}{t.repeat !== 'once' && <Chip tone="green">repeats</Chip>}{t.difficulty && <span className="effort-chip" style={{ ['--ec' as string]: DIFF_COLOR[t.difficulty].bar }} title={`${pointsOf(t.difficulty)} points when done`}><i className="diff" style={{ background: DIFF_COLOR[t.difficulty].bar }} />{DIFFICULTIES.find((x) => x.value === t.difficulty)?.label} · {pointsOf(t.difficulty)}</span>}{t.truncated && <Chip tone="amber">shortened</Chip>}</span></div>))}</div>}
        {plan.skipped.length > 0 && <div className="tiny muted">Skipped: {plan.skipped.slice(0, 4).map((s) => `“${s.line.slice(0, 40)}” (${WHY[s.why]})`).join(' · ')}{plan.skipped.length > 4 ? ` · and ${plan.skipped.length - 4} more` : ''}</div>}
      </div>
    </Modal>
  );
}
