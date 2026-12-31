import { AiTidy } from '../ai/AiTidy';
import { useState } from 'react';
import type { Adjustment } from '../../domain/scoring';
import type { ScreeningFinding } from '../../domain/types';
import { Icon } from '../../ui/kit';

/**
 * What the recruiter types in after the call: only their own words. There is no score to pick — when it is saved the CV and these words are
 * compared with the job description (and the mandate's extra criteria) again, and the report shows what was understood and how far the score moved.
 */
export interface FindingDraft { key: string; topic: string; kind: 'skill' | 'general'; answer: string }
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(Math.round(n * 10) / 10)}`;

/** "Record what you found" under a question or a probe: the answer in your words, and — once saved — what the tool read from it and what it did to the score. */
export function AnswerBox({ itemKey, topic, kind, existing, adjustment, onSave, onRemove }: { itemKey: string; topic: string; kind: 'skill' | 'general'; existing?: ScreeningFinding; adjustment?: Adjustment; onSave: (d: FindingDraft) => Promise<void>; onRemove?: (id: string) => Promise<void> }) {
  const [open, setOpen] = useState(false); const [answer, setAnswer] = useState(existing?.answer ?? ''); const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await onSave({ key: itemKey, topic, kind, answer: answer.trim() }); setOpen(false); } finally { setBusy(false); }
  }
  const delta = adjustment?.delta;
  if (!open) {
    return existing
      ? <div className="ans saved"><div className="grow"><b>Your finding</b>{delta !== undefined && delta !== 0 && <span className={`ans-d ${delta > 0 ? 'up' : 'down'}`}> {signed(delta)} points</span>}{existing.answer && <div className="small dim" style={{ whiteSpace: 'pre-wrap' }}>“{existing.answer}”</div>}{adjustment?.read && <div className="tiny muted">{adjustment.read}</div>}</div>
        <button type="button" className="btn xs" onClick={() => { setAnswer(existing.answer); setOpen(true); }} aria-label={`Change your finding on ${topic}`}>Change</button></div>
      : <button type="button" className="btn xs ans-add" onClick={() => setOpen(true)} aria-label={`Record what you found on ${topic}`}><Icon n="edit" size={12} /> Record what you found</button>;
  }
  return (
    <div className="ans open stack-s">
      <label className="lbl" htmlFor={`ans-${itemKey}`}>What the candidate said</label>
      <textarea id={`ans-${itemKey}`} className="textarea" rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Their answer, in your words — e.g. “Led the treasury team for 4 years at ABC; no exposure to IPO work; happy to relocate to Mumbai.”" autoFocus />
      <AiTidy value={answer} onApply={setAnswer} />
      <div className="tiny muted">You do not give a score. When you save, the CV and everything you have written are compared with the job description again and the score is worked out afresh.</div>
      <div className="row wrap"><button type="button" className="btn primary sm" onClick={save} disabled={busy || !answer.trim()}>{busy ? <span className="spinner" /> : 'Save and re-score'}</button><button type="button" className="btn sm" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
        {existing && onRemove && <button type="button" className="btn sm danger-ghost right" onClick={async () => { setBusy(true); try { await onRemove(existing.id); setOpen(false); } finally { setBusy(false); } }} disabled={busy}>Remove my finding</button>}</div>
    </div>
  );
}

/** Findings that do not belong to a listed question — the recruiter's own — and the form to add one. */
export function OwnFindings({ findings, adjustments, onSave, onRemove }: { findings: ScreeningFinding[]; adjustments: Adjustment[]; onSave: (d: FindingDraft) => Promise<void>; onRemove: (id: string) => Promise<void> }) {
  const [adding, setAdding] = useState(false); const [topic, setTopic] = useState('');
  return (
    <div className="stack-s">
      {findings.map((f) => <div key={f.id}><div className="small"><b>{f.topic}</b></div><AnswerBox itemKey={f.key} topic={f.topic} kind={f.kind} existing={f} adjustment={adjustments.find((a) => a.key === f.key)} onSave={onSave} onRemove={onRemove} /></div>)}
      {!adding ? <div><button type="button" className="btn sm" onClick={() => setAdding(true)}><Icon n="plus" size={13} /> Add something else you found out</button></div>
        : <div className="ans open stack-s"><label className="lbl" htmlFor="own-topic">What was it about?</label><input id="own-topic" className="input" value={topic} maxLength={120} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Reason for leaving, Family situation, Competing offer…" autoFocus />
          {topic.trim() ? <AnswerBox key={topic} itemKey={`custom:${Date.now().toString(36)}`} topic={topic.trim()} kind="general" onSave={async (d) => { await onSave(d); setAdding(false); setTopic(''); }} /> : <div className="tiny muted">Type a few words first.</div>}
          <div><button type="button" className="btn xs" onClick={() => { setAdding(false); setTopic(''); }}>Cancel</button></div></div>}
    </div>
  );
}
