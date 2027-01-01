import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { ALL_RECRUITMENT_KEYS, useAction, useToday } from '../../data/hooks';
import { emptyFields, labelOfField, patchFrom, recordOf, type CallFieldKey } from '../../domain/callFacts';
import type { Extraction } from '../../../supabase/functions/slate-ai/logic';
import type { Candidate, MandateRow } from '../../domain/types';
import { Chip, Icon, TextArea } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { aiHealth, runAi } from './aiClient';
import { deepRead, type Crit } from './deepRead';
import { imageToDataUrl, IMAGE_ACCEPT, isImageFile, scanReaderOn, seeText } from '../../lib/seeing';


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
  const pics = useRef<HTMLInputElement>(null); const [seeing, setSeeing] = useState(false);
  /** Photos or screenshots of notes (handwriting, a WhatsApp chat): read by the AI into the box, for the recruiter to check before anything is saved. */
  async function addPictures(list: FileList | null) {
    const files = [...(list ?? [])].filter(isImageFile).slice(0, 4); if (pics.current) pics.current.value = ''; if (!files.length) return;
    if (!scanReaderOn()) { toast.warn('Switch on “Read scans and photos with AI” in Settings first — a picture of notes is sent to the AI reader to be read.'); return; }
    setSeeing(true);
    const got = await run(async () => seeText(await Promise.all(files.map(imageToDataUrl)), 'notes'));
    setSeeing(false); if (!got) return;
    if (got.unreadable) { toast.warn('Nothing legible could be read in that picture.'); return; }
    setText((t) => `${t.trim() ? `${t.trim()}\n\n` : ''}${got.text}`); toast.ok(`Read ${files.length} picture${files.length === 1 ? '' : 's'} into the box — check it, then press the button`);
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
        {ai && <><input ref={pics} type="file" hidden multiple accept={IMAGE_ACCEPT} aria-label="Add a photo or screenshot of the call notes" onChange={(e) => void addPictures(e.target.files)} /><button type="button" className="btn sm" onClick={() => pics.current?.click()} disabled={busy || seeing} title="A photo of handwritten notes or a screenshot of a chat; the AI reads it into the box">{seeing ? <><span className="spinner" /> Reading the picture…</> : <><Icon n="image" size={14} /> Add a photo</>}</button></>}
        <button type="button" className="btn primary sm" onClick={go} disabled={busy || text.trim().length < 20} title={ai ? 'Saves the call as a note, fills empty fields it finds, and updates the AI read (about two AI requests)' : 'Saves the call as a note'}>{busy ? <><span className="spinner" /> {step || 'Working…'}</> : ai ? 'Read the call and update' : 'Save the call'}</button>
        <span className="tiny muted">{ai ? 'It fills only fields that are empty, and shows you each one so you can undo it.' : 'The AI is off, so the call is saved as a note only.'}</span>
      </div>
      {filled.length > 0 && <div className="banner small" role="status" data-testid="call-filled"><div><b>Filled in from your call:</b>{' '}{filled.map((f) => <Chip key={f.key} tone="green" title={f.quote ? `“${f.quote}”` : undefined}>{labelOfField(f.key)}: {f.value}</Chip>)}</div><button type="button" className="btn xs" onClick={revert} disabled={busy}>Undo</button></div>}
      {undone && <div className="tiny muted">Undone.</div>}
    </section>
  );
}
