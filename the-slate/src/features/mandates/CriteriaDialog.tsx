import { useState } from 'react';
import { api } from '../../data/api';
import { useAction } from '../../data/hooks';
import type { MandateCriterion } from '../../domain/types';
import { Icon } from '../../ui/kit';
import { Modal } from '../../ui/Modal';

type Importance = MandateCriterion['importance'];
const IMPORTANCE: { value: Importance; label: string }[] = [{ value: 'must', label: 'Must-have' }, { value: 'important', label: 'Important' }, { value: 'nice', label: 'Nice to have' }];
export const importanceLabel = (i: Importance) => IMPORTANCE.find((x) => x.value === i)!.label;

/** "What else to look for": the extra things the hiring manager mentioned that are not in the job description. They count in every candidate's fit score. */
export function CriteriaDialog({ mandateId, current, hasCandidates, onClose, onSaved }: { mandateId: string; current: MandateCriterion[]; hasCandidates: boolean; onClose: () => void; onSaved: () => void }) {
  const { run, busy } = useAction();
  const [rows, setRows] = useState<{ text: string; importance: Importance }[]>(current.length ? current.map((c) => ({ text: c.text, importance: c.importance })) : [{ text: '', importance: 'important' }]);
  const set = (i: number, patch: Partial<{ text: string; importance: Importance }>) => setRows((cur) => cur.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const clean = rows.map((r) => ({ ...r, text: r.text.trim() })).filter((r) => r.text);
  const dirty = JSON.stringify(clean) !== JSON.stringify(current.map((c) => ({ text: c.text, importance: c.importance })));
  async function save() {
    const ok = await run(() => api.saveCriteria(mandateId, clean), { success: clean.length ? 'Saved' : 'Extra criteria cleared' }); if (ok !== undefined) onSaved();
  }
  return (
    <Modal wide title="What else to look for in the CVs" dirty={dirty} onClose={onClose}
      footer={<><span className="tiny muted" style={{ marginRight: 'auto' }}>{hasCandidates ? 'Saving re-scores the candidates who have a CV.' : 'These count in every candidate’s fit score.'}</span><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn primary" type="button" onClick={save} disabled={busy || !dirty}>{busy ? <span className="spinner" /> : 'Save'}</button></>}>
      <div className="stack">
        <div className="dim small">Things the hiring manager told you that are <b>not in the job description</b> — a market, a kind of company, a skill, a trait. Each one is looked for in every CV and counts in the fit score; a missing must-have lowers it and becomes a question for your screening call. Write each as a short phrase; <b>“GCC or Middle East”</b> means either will do.</div>
        <div className="stack-s" aria-label="Extra criteria">
          {rows.map((r, i) => (
            <div className="crit-row" key={i}>
              <input className="input" value={r.text} maxLength={2000} onChange={(e) => set(i, { text: e.target.value })} placeholder="e.g. Has run a Middle East business" aria-label={`Criterion ${i + 1}`} autoFocus={i === rows.length - 1 && !r.text && rows.length > 1}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (r.text.trim() && i === rows.length - 1) setRows([...rows, { text: '', importance: 'important' }]); } }} />
              <select className="select" value={r.importance} onChange={(e) => set(i, { importance: e.target.value as Importance })} aria-label={`How much criterion ${i + 1} matters`}>{IMPORTANCE.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              <button type="button" className="btn xs danger-ghost" onClick={() => setRows(rows.length > 1 ? rows.filter((_, k) => k !== i) : [{ text: '', importance: 'important' }])} aria-label={`Remove criterion ${i + 1}`}><Icon n="trash" size={13} /></button>
            </div>))}
        </div>
        <div><button type="button" className="btn sm" onClick={() => setRows([...rows, { text: '', importance: 'important' }])} disabled={rows.length >= 30}><Icon n="plus" size={14} /> Add another</button></div>
      </div>
    </Modal>
  );
}
