import { useState } from 'react';
import { api } from '../../data/api';
import { useAction } from '../../data/hooks';
import type { PipelineRow, Step } from '../../domain/types';
import { fmtDateShort } from '../../lib/time';
import { Empty, Icon, TextInput } from '../../ui/kit';
import { useConfirm } from '../../ui/Confirm';

/**
 * The checklist of one candidate: tick steps, and add your own ("Send the offer letter draft", "Collect two references") with an optional due date.
 * A step belongs to one of the candidate's mandates (that is how the checklist is stored), so a candidate who is on no mandate yet is asked to be added to one first.
 */
export function CandidateChecklist({ candidateId, steps, rows, invalidate, onAddToMandate }: { candidateId: string; steps: Step[]; rows: PipelineRow[]; invalidate: unknown[]; onAddToMandate: () => void }) {
  const { run, busy } = useAction(); const confirm = useConfirm();
  const [title, setTitle] = useState(''); const [due, setDue] = useState(''); const [mandateId, setMandateId] = useState('');
  const mandates = rows.map((r) => ({ id: r.mandate_id, label: `${r.mandate_title}${r.mandate_company ? ` — ${r.mandate_company}` : ''}` }));
  const chosen = mandateId && mandates.some((m) => m.id === mandateId) ? mandateId : mandates[0]?.id ?? '';
  const titleOf = (id: string) => mandates.find((m) => m.id === id)?.label ?? '';
  const nextSeq = steps.reduce((n, s) => Math.max(n, Number(s.seq) || 0), 0) + 1;
  async function add() {
    if (!title.trim() || !chosen) return;
    const ok = await run(async () => { await api.addStep({ mandateId: chosen, candidateId, title, dueDate: due || null, seq: nextSeq }); return true; }, { success: 'Step added to the checklist', invalidate: invalidate as never });
    if (ok) { setTitle(''); setDue(''); }
  }
  async function remove(s: Step) {
    if (!(await confirm({ title: 'Remove this step?', body: `“${s.title}” is removed from the checklist for good.`, confirm: 'Remove', danger: true }))) return;
    await run(() => api.deleteStep(s.id), { success: 'Step removed', invalidate: invalidate as never });
  }
  return (
    <div className="stack">
      {mandates.length === 0
        ? <div className="banner warn small"><span className="grow">A checklist step belongs to a mandate. Add this candidate to a mandate first, then add steps here.</span><button className="btn sm" onClick={onAddToMandate}>Add to a mandate</button></div>
        : <form className="row wrap" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); void add(); }} aria-label="Add a checklist step">
          <div className="grow" style={{ minWidth: 220 }}><TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a step — e.g. Collect two references" aria-label="New checklist step" maxLength={200} /></div>
          <label className="small muted" style={{ display: 'grid', gap: 2 }}>Due (optional)<input type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date of the new step" /></label>
          {mandates.length > 1 && <label className="small muted" style={{ display: 'grid', gap: 2 }}>For mandate<select className="select" value={chosen} onChange={(e) => setMandateId(e.target.value)} aria-label="Mandate this step belongs to">{mandates.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>}
          <button className="btn primary" type="submit" disabled={busy || !title.trim()}><Icon n="plus" size={15} /> Add step</button>
        </form>}
      {steps.length === 0
        ? <Empty title="No checklist steps yet">{mandates.length ? 'Type the first step above and press Add step.' : 'Steps you add appear here.'}</Empty>
        : <div className="stack-s">{steps.map((s) => (
          <div key={s.id} className="row" style={{ alignItems: 'flex-start' }}>
            <input type="checkbox" className="cb" checked={s.status === 'done'} onChange={(e) => run(() => api.setStep(s.id, { status: e.target.checked ? 'done' : 'todo' }), { invalidate: invalidate as never })} aria-label={s.title} />
            <div className="grow"><span style={{ textDecoration: s.status === 'done' ? 'line-through' : 'none', opacity: s.status === 'done' ? .6 : 1 }}>{s.title}</span>
              <div className="tiny muted">{[s.phase, mandates.length > 1 ? titleOf(s.mandate_id) : '', s.due_date && s.status !== 'done' ? `due ${fmtDateShort(s.due_date)}` : ''].filter(Boolean).join(' · ')}</div></div>
            {s.is_adhoc && <button className="btn xs danger-ghost" onClick={() => remove(s)} aria-label={`Remove the step “${s.title}”`} title="Remove this step"><Icon n="trash" size={12} /></button>}
          </div>))}</div>}
    </div>
  );
}
