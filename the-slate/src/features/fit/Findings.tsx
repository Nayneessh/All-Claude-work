import { useState } from 'react';
import type { Adjustment } from '../../domain/scoring';
import type { ScreeningFinding } from '../../domain/types';
import { Icon } from '../../ui/kit';

/** What the recruiter types in: the answer, and what it means. `verdict` + `magnitude` follow the same rules as the stored finding. */
export interface FindingDraft { key: string; topic: string; kind: 'skill' | 'general'; verdict: ScreeningFinding['verdict']; magnitude: number; answer: string }

/** One dropdown choice → the stored verdict and size. Skills: has it / partly / does not. Everything else: moves the score up or down a little or a lot. */
const SKILL_OPTIONS = [
  { value: 'confirmed', label: 'Has it — confirmed on the call', verdict: 'confirmed', magnitude: 0 },
  { value: 'partial', label: 'Partly — some exposure', verdict: 'partial', magnitude: 0 },
  { value: 'not', label: 'Does not have it', verdict: 'not', magnitude: 0 },
] as const;
const GENERAL_OPTIONS = [
  { value: 'better6', label: 'Improves the picture a lot (+6)', verdict: 'better', magnitude: 6 },
  { value: 'better3', label: 'Improves it a little (+3)', verdict: 'better', magnitude: 3 },
  { value: 'neutral', label: 'No change — just a note', verdict: 'neutral', magnitude: 0 },
  { value: 'worse3', label: 'Lowers it a little (−3)', verdict: 'worse', magnitude: 3 },
  { value: 'worse6', label: 'Lowers it a lot (−6)', verdict: 'worse', magnitude: 6 },
] as const;
const optionOf = (kind: 'skill' | 'general', f?: Pick<ScreeningFinding, 'verdict' | 'magnitude'>) => {
  const list = kind === 'skill' ? SKILL_OPTIONS : GENERAL_OPTIONS; if (!f) return list[kind === 'skill' ? 0 : 2].value;
  return list.find((o) => o.verdict === f.verdict && (kind === 'skill' || o.magnitude === f.magnitude))?.value ?? list[0].value;
};
export const verdictLabel = (f: Pick<ScreeningFinding, 'kind' | 'verdict' | 'magnitude'>): string => (f.kind === 'skill' ? SKILL_OPTIONS : GENERAL_OPTIONS).find((o) => o.verdict === f.verdict && (f.kind === 'skill' || o.magnitude === f.magnitude))?.label ?? f.verdict;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(Math.round(n * 10) / 10)}`;

/** "Record what you found" under a question or a probe: the answer, what it means, and what it did to the score. */
export function AnswerBox({ itemKey, topic, kind, existing, delta, onSave, onRemove }: { itemKey: string; topic: string; kind: 'skill' | 'general'; existing?: ScreeningFinding; delta?: number; onSave: (d: FindingDraft) => Promise<void>; onRemove?: (id: string) => Promise<void> }) {
  const [open, setOpen] = useState(false); const [answer, setAnswer] = useState(existing?.answer ?? ''); const [choice, setChoice] = useState<string>(optionOf(kind, existing)); const [busy, setBusy] = useState(false);
  const list = kind === 'skill' ? SKILL_OPTIONS : GENERAL_OPTIONS;
  async function save() {
    const o = list.find((x) => x.value === choice)!; setBusy(true);
    try { await onSave({ key: itemKey, topic, kind, verdict: o.verdict, magnitude: o.magnitude, answer: answer.trim() }); setOpen(false); } finally { setBusy(false); }
  }
  if (!open) {
    return existing
      ? <div className="ans saved" data-verdict={existing.verdict}><div className="grow"><b>Your finding: {verdictLabel(existing)}</b>{delta !== undefined && delta !== 0 && <span className={`ans-d ${delta > 0 ? 'up' : 'down'}`}> {signed(delta)} points</span>}{existing.answer && <div className="small dim" style={{ whiteSpace: 'pre-wrap' }}>“{existing.answer}”</div>}</div>
        <button type="button" className="btn xs" onClick={() => { setAnswer(existing.answer); setChoice(optionOf(kind, existing)); setOpen(true); }} aria-label={`Change your finding on ${topic}`}>Change</button></div>
      : <button type="button" className="btn xs ans-add" onClick={() => setOpen(true)} aria-label={`Record what you found on ${topic}`}><Icon n="edit" size={12} /> Record what you found</button>;
  }
  return (
    <div className="ans open stack-s">
      <label className="lbl" htmlFor={`ans-${itemKey}`}>What the candidate said</label>
      <textarea id={`ans-${itemKey}`} className="textarea" rows={3} value={answer} maxLength={4000} onChange={(e) => setAnswer(e.target.value)} placeholder="Their answer, in your words…" autoFocus />
      <label className="lbl" htmlFor={`ver-${itemKey}`}>{kind === 'skill' ? 'So, does the candidate have it?' : 'What does this do to your view of the candidate?'}</label>
      <select id={`ver-${itemKey}`} className="select" value={choice} onChange={(e) => setChoice(e.target.value)}>{list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      <div className="row wrap"><button type="button" className="btn primary sm" onClick={save} disabled={busy}>{busy ? <span className="spinner" /> : 'Save and update the score'}</button><button type="button" className="btn sm" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
        {existing && onRemove && <button type="button" className="btn sm danger-ghost right" onClick={async () => { setBusy(true); try { await onRemove(existing.id); setOpen(false); } finally { setBusy(false); } }} disabled={busy}>Remove my finding</button>}</div>
    </div>
  );
}

/** Findings that do not belong to a listed question — the recruiter's own — and the form to add one. */
export function OwnFindings({ findings, adjustments, onSave, onRemove }: { findings: ScreeningFinding[]; adjustments: Adjustment[]; onSave: (d: FindingDraft) => Promise<void>; onRemove: (id: string) => Promise<void> }) {
  const [adding, setAdding] = useState(false); const [topic, setTopic] = useState('');
  return (
    <div className="stack-s">
      {findings.map((f) => <div key={f.id}><div className="small"><b>{f.topic}</b></div><AnswerBox itemKey={f.key} topic={f.topic} kind={f.kind} existing={f} delta={adjustments.find((a) => a.key === f.key)?.delta} onSave={onSave} onRemove={onRemove} /></div>)}
      {!adding ? <div><button type="button" className="btn sm" onClick={() => setAdding(true)}><Icon n="plus" size={13} /> Add something else you found out</button></div>
        : <div className="ans open stack-s"><label className="lbl" htmlFor="own-topic">What was it about?</label><input id="own-topic" className="input" value={topic} maxLength={120} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Reason for leaving, Family situation, Competing offer…" autoFocus />
          {topic.trim() ? <AnswerBox key={topic} itemKey={`custom:${Date.now().toString(36)}`} topic={topic.trim()} kind="general" onSave={async (d) => { await onSave(d); setAdding(false); setTopic(''); }} /> : <div className="tiny muted">Type a few words first.</div>}
          <div><button type="button" className="btn xs" onClick={() => { setAdding(false); setTopic(''); }}>Cancel</button></div></div>}
    </div>
  );
}
