import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { ALL_RECRUITMENT_KEYS, useAction, useToday } from '../../data/hooks';
import { emptyFields, labelOfField, patchFrom, type CallFieldKey } from '../../domain/callFacts';
import type { Extraction } from '../../../supabase/functions/slate-ai/logic';
import type { Candidate, MandateRow } from '../../domain/types';
import { Chip, Icon, TextArea } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { aiHealth, runAi } from './aiClient';
import { deepRead, type Crit } from './deepRead';

/** The candidate record exactly as the save function wants it: it overwrites every field, so a change is sent as the whole record with the change in it. */
const recordOf = (c: Candidate, patch: Record<string, unknown>) => { const t = (v: string | null) => v ?? ''; return { id: c.id, name: c.name, current_company: t(c.current_company), designation: t(c.designation), phone: t(c.phone), phone2: t(c.phone2), email: t(c.email), email2: t(c.email2), source: t(c.source),
  current_ctc: t(c.current_ctc), expected_ctc: t(c.expected_ctc), additional_benefits: t(c.additional_benefits), notice_period: t(c.notice_period), current_location: t(c.current_location), open_to_relocate: c.open_to_relocate, notes: t(c.notes), ...patch }; };

type Undo = { candidateId: string; restore: Record<string, unknown>; set: Record<string, unknown> } | null;

/**
 * AFTER THE CALL. Type or paste what was said — the whole conversation if you like, there is no length limit. It is saved as a note on this candidate, the AI reads all of it for facts the
 * candidate stated about themselves and fills in ONLY the fields that were empty (a filled field is never touched; each one can be undone), and the AI read is made again with the call as evidence.
 */
export function CallRead({ candidate, mandate, jdDoc, criteria, ready }: { candidate: Candidate; mandate: MandateRow; jdDoc: { id: string; path: string; file_name: string } | undefined; criteria: Crit[]; ready: boolean }) {
  const [text, setText] = useState(''); const { run, busy } = useAction(); const qc = useQueryClient(); const toast = useToast(); const today = useToday();
  const health = useQuery({ queryKey: ['ai', 'health'], queryFn: aiHealth, staleTime: 60_000, retry: false }); const ai = !!health.data?.ai;
  const [step, setStep] = useState(''); const [filled, setFilled] = useState<{ key: CallFieldKey; value: string; quote: string }[]>([]); const undo = useRef<Undo>(null); const [undone, setUndone] = useState(false);
  const fresh = () => Promise.all([...ALL_RECRUITMENT_KEYS, ['ai'], ['cand-detail'], ['candidate'], ['findings']].map((k) => qc.invalidateQueries({ queryKey: k })));

  async function go() {
    const body = text.trim(); if (body.length < 20) return; setFilled([]); setUndone(false); undo.current = null;
    const ok = await run(async () => {
      setStep('Saving the call…'); await api.addComment({ mandateId: mandate.id, candidateId: candidate.id, body });
      let found: Extraction['fields'] = [];
      if (ai) {
        const cand = (await api.candidate(candidate.id)) ?? candidate; const want = emptyFields(cand);
        if (want.length) {
          setStep('Reading the whole call for facts…');
          const out = await runAi<Extraction>('extract', { callNotes: [body], want, today });
          const { patch, applied } = patchFrom(cand, out.result.fields);
          if (applied.length) {
            const prev: Record<string, unknown> = {}; for (const a of applied) prev[a.key] = cand[a.key] ?? null;
            await api.saveCandidate(recordOf(cand, patch as Record<string, unknown>)); undo.current = { candidateId: candidate.id, restore: prev, set: patch as Record<string, unknown> };
            found = applied.map((a) => ({ key: a.key, value: a.value, quote: out.result.fields.find((f) => f.key === a.key)?.quote ?? '' }));
          }
        }
        if (ready && jdDoc) { setStep('Updating the AI read with the call…'); await deepRead({ mandate, jdDoc, criteria, candidateId: candidate.id, today, step: setStep }); }
      }
      setFilled(found.map((f) => ({ ...f, key: f.key as CallFieldKey }))); return true;
    }, { invalidate: [] });
    setStep(''); await fresh();
    if (ok) { setText(''); toast.ok(ai ? 'The call was read and the AI read is up to date' : 'The call was saved as a note'); }
  }
  async function revert() {
    const u = undo.current; if (!u) return;
    await run(async () => {
      const cand = await api.candidate(u.candidateId); if (!cand) return;
      const back: Record<string, unknown> = {}; for (const k of Object.keys(u.restore)) if (JSON.stringify((cand as unknown as Record<string, unknown>)[k] ?? null) === JSON.stringify(u.set[k] ?? null)) back[k] = u.restore[k]; // only what is still as the call left it
      await api.saveCandidate(recordOf(cand, back));
    }, { success: 'Those fields are back as they were' });
    undo.current = null; setUndone(true); setFilled([]); await fresh();
  }
  return (
    <section className="ai-panel" aria-label="After the call" data-testid="call-read">
      <div className="ai-panel-h"><Icon n="phone" size={15} /> <b>After the call</b><span className="tiny muted"> · paste or type what was said — all of it is read</span></div>
      <TextArea rows={5} value={text} onChange={(e) => setText(e.target.value)} aria-label="What was said on the call" placeholder="The whole conversation, or your notes: what they said about notice, pay, why they would move, their scope, doubts…" />
      <div className="row wrap">
        <button type="button" className="btn primary sm" onClick={go} disabled={busy || text.trim().length < 20} title={ai ? 'Saves the call as a note, fills empty fields it finds, and updates the AI read (about two AI requests)' : 'Saves the call as a note'}>{busy ? <><span className="spinner" /> {step || 'Working…'}</> : ai ? 'Read the call and update' : 'Save the call'}</button>
        <span className="tiny muted">{ai ? 'It fills only fields that are empty, and shows you each one so you can undo it.' : 'The AI is off, so the call is saved as a note only.'}</span>
      </div>
      {filled.length > 0 && <div className="banner small" role="status" data-testid="call-filled"><div><b>Filled in from your call:</b>{' '}{filled.map((f) => <Chip key={f.key} tone="green" title={f.quote ? `“${f.quote}”` : undefined}>{labelOfField(f.key)}: {f.value}</Chip>)}</div><button type="button" className="btn xs" onClick={revert} disabled={busy}>Undo</button></div>}
      {undone && <div className="tiny muted">Undone.</div>}
    </section>
  );
}
