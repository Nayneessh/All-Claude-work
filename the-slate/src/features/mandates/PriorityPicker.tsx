import { api } from '../../data/api';
import { ALL_RECRUITMENT_KEYS, useAction } from '../../data/hooks';
import { URGENCIES, type Urgency } from '../../domain/types';

/** The mandate's priority, changed with one click: Low · Medium · High · Critical (the top level). Saves only the priority. */
const DOT: Record<Urgency, string> = { Low: 'var(--text-3)', Medium: 'var(--info)', High: 'var(--amber)', Critical: 'var(--red)' };
export function PriorityPicker({ id, value, readOnly }: { id: string; value: Urgency; readOnly?: boolean }) {
  const { run, busy } = useAction();
  if (readOnly) return <div className="row wrap gap-s"><span className="small muted" style={{ marginRight: 2 }}>Priority</span><span className="opt prio on" aria-label={`Priority: ${value}`}><i className="diff" style={{ background: DOT[value] }} />{value}</span></div>;
  return (
    <div className="row wrap gap-s" role="radiogroup" aria-label="Priority">
      <span className="small muted" style={{ marginRight: 2 }}>Priority</span>
      {URGENCIES.map((u) => (
        <button key={u} type="button" role="radio" aria-checked={value === u} className={`opt prio ${value === u ? 'on' : ''}`} disabled={busy}
          title={value === u ? `Priority is ${u}` : `Set the priority to ${u}`}
          onClick={() => { if (u !== value) void run(() => api.setMandateUrgency(id, u), { success: `Priority set to ${u}`, invalidate: [...ALL_RECRUITMENT_KEYS] }); }}>
          <i className="diff" style={{ background: DOT[u] }} />{u}
        </button>))}
    </div>
  );
}
