import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAction } from '../../data/hooks';
import { aiKey, callPayload, compareScores, fitPayload, jdPayload, mergeRubric } from '../../domain/ai/payload';
import type { CallGuide, FitReading, JdReading } from '../../../supabase/functions/slate-ai/logic';
import type { Candidate, MandateRow, ScreeningFinding } from '../../domain/types';
import { Chip, Icon, Loading, Section } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { textOf } from '../fit/scoring';
import { aiHealth, runAi } from './aiClient';

/** The AI reader (docs/AI.md): a second, deeper opinion beside the built-in screening. It never changes a stored score, keyword or mandate; results are kept and shared. */
const NOTE = 'Names, phone numbers, e-mail addresses and links are removed before anything is sent. Every quote below is checked against the document; one that is not really in it is marked and cannot raise a score.';
type Review<T> = { id: string; inputs_key: string; result: T; meta: Record<string, unknown>; updated_at: string } | null;

function useHealth() { return useQuery({ queryKey: ['ai-health'], queryFn: aiHealth, staleTime: 300_000 }); }
function useReview<T>(mandateId: string, kind: 'jd' | 'fit' | 'call', candidateId?: string) {
  return useQuery({ queryKey: ['ai', kind, mandateId, candidateId ?? null], queryFn: () => api.aiReview(mandateId, kind, candidateId ?? null) as Promise<Review<T>> });
}
const Off = () => <div className="small muted">The AI reader is not switched on yet — the built-in screening above works as before. (Owner: see docs/AI.md.)</div>;
const Quote = ({ q, found }: { q: string; found: boolean }) => (q ? <div className={`ai-quote ${found ? '' : 'off'}`} title={found ? 'Found in the document' : 'Not found in the document: treat with care'}>{found ? '✓' : '⚠'} “{q}”</div> : null);
const List = ({ items }: { items: ReactNode[] }) => (items.length ? <ul className="ai-list small">{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : <div className="small muted">None.</div>);
const H = ({ children }: { children: ReactNode }) => <div className="bold small" style={{ marginTop: 10 }}>{children}</div>;
const IMP = { must: 'gold', important: 'info', nice: undefined } as const; const VERD = { meets: 'green', partly: 'amber', missing: 'red', unclear: undefined } as const;
const SEV = { high: 'red', medium: 'amber', low: undefined } as const;

function Copy({ text, label }: { text: string; label: string }) {
  const toast = useToast();
  return <button className="btn xs" type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); toast.ok(`${label} copied`); } catch { toast.warn('Copy failed — select the text and copy it.'); } }}><Icon n="copy" size={12} /> Copy</button>;
}
const Foot = ({ meta, stale }: { meta: Record<string, unknown>; stale: boolean }) => (
  <div className="tiny muted" style={{ marginTop: 8 }}>{stale && <Chip tone="amber">out of date — run again</Chip>} Read by {String(meta.model ?? 'AI')}{Number(meta.unverified) > 0 ? ` · ${meta.unverified} quote(s) not found in the document` : ''}{meta.repaired ? ' · corrected once' : ''}. {NOTE}</div>
);

// ================================================================= the job description
export function JdReadingView({ r }: { r: JdReading }) {
  const kw = r.keywords; const groups: [string, string[]][] = [['Titles to search', kw.titles], ['Must-have skills', kw.must_skills], ['Adjacent skills (same ability, other words)', kw.adjacent_skills], ['Tools, standards, regulations', kw.tools_and_standards], ['Target employers', kw.target_companies], ['Leave out', kw.exclude]];
  return (
    <div className="stack-s">
      <div className="bold">{r.headline}</div><div className="small">{r.role_in_plain_words}</div>
      <div className="small"><b>Seniority read:</b> {r.seniority_read.level}{r.seniority_read.note ? ` — ${r.seniority_read.note}` : ''}<Quote q={r.seniority_read.evidence} found={true} /></div>
      {r.red_flags.length > 0 && <><H>Problems with this JD</H><List items={r.red_flags.map((f) => <span><Chip tone="amber">{f.issue}</Chip> {f.detail}<Quote q={f.quote} found={f.found} /></span>)} /></>}
      <H>Must-haves</H><List items={r.must_haves.map((m) => <span><b>{m.item}</b> — {m.why}<Quote q={m.quote} found={m.found} /></span>)} />
      {r.nice_to_haves.length > 0 && <><H>Nice to have</H><List items={r.nice_to_haves.map((m) => <span>{m.item}<Quote q={m.quote} found={m.found} /></span>)} /></>}
      {r.hidden_requirements.length > 0 && <><H>Not written, but implied</H><List items={r.hidden_requirements.map((h) => <span><b>{h.item}</b> — {h.reasoning}</span>)} /></>}
      <H>Where to look</H><List items={r.talent_pools.map((t) => <span><Chip tone={t.kind === 'company' ? 'purple' : 'info'}>{t.kind}</Chip> <b>{t.value}</b> — {t.why}</span>)} />
      <H>Search language</H>
      <div className="ai-cols">{groups.filter(([, v]) => v.length).map(([label, v]) => (
        <div key={label}><div className="row"><span className="tiny muted grow">{label}</span><Copy text={v.join(', ')} label={label} /></div><div className="row wrap" style={{ gap: 4 }}>{v.map((x) => <Chip key={x}>{x}</Chip>)}</div></div>))}</div>
      {r.boolean_strings.map((b, i) => <div key={i} className="row"><code className="small grow" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{b}</code><Copy text={b} label="Search string" /></div>)}
      <H>Screening rubric (what every CV is judged against)</H>
      <List items={r.screening_rubric.map((c) => <span><Chip tone={IMP[c.importance]}>{c.importance}</Chip> <b>{c.criterion}</b> — {c.how_to_verify}</span>)} />
      {r.questions_for_hiring_manager.length > 0 && <><H>Ask the hiring manager</H><List items={r.questions_for_hiring_manager} /></>}
    </div>
  );
}

export function AiJdCard({ mandate, jdDoc, criteria }: { mandate: MandateRow; jdDoc: { id: string; path: string; file_name: string } | undefined; criteria: { text: string; importance: string }[] }) {
  const { run, busy } = useAction(); const health = useHealth(); const rev = useReview<JdReading>(mandate.id, 'jd'); const [open, setOpen] = useState(false);
  const key = jdDoc ? aiKey(jdDoc.id, criteria.map((c) => `${c.text}~${c.importance}`).sort().join('|')) : '';
  const stale = !!rev.data && !!jdDoc && rev.data.inputs_key !== key;
  async function analyse() {
    if (!jdDoc) return;
    await run(async () => {
      const text = await textOf('jd', jdDoc); if (!text || text.trim().length < 80) throw new Error('The job description has no readable text (it may be a scan). Upload a text PDF or a Word file.');
      const notes = (await api.comments({ mandateId: mandate.id })).filter((c) => !c.candidate_id).map((c) => c.body);
      const out = await runAi<JdReading>('jd', jdPayload(mandate, text, criteria, notes));
      await api.saveAiReview('jd', mandate.id, null, key, out.result, out.meta); setOpen(true);
    }, { success: 'AI read of the job description saved', invalidate: [['ai']] });
  }
  const r = rev.data?.result;
  return (
    <Section title={<><Icon n="spark" size={15} /> AI read of the job description</>} sub="a second opinion — the built-in keywords above are unchanged"
      actions={health.data?.ai && jdDoc ? <button className="btn sm primary" onClick={analyse} disabled={busy} title="Uses one AI request">{busy ? <><span className="spinner" /> Reading… up to a minute</> : r ? 'Run again' : 'Analyse with AI'}</button> : undefined}>
      {rev.isLoading || health.isLoading ? <Loading /> : !jdDoc ? <div className="small muted">Upload the job description first.</div>
        : !r ? (health.data?.ai ? <div className="small muted">Finds what a keyword scan misses: the real seniority, what is implied but unwritten, contradictions that will cost weeks, where the right people sit, ready-to-paste search strings and a rubric to judge every CV against. Uses one AI request.</div> : <Off />)
        : <div className="stack-s"><div className="row"><span className="small grow">{r.headline}</span><button className="btn xs" onClick={() => setOpen((o) => !o)}>{open ? 'Hide the full read' : 'Show the full read'}</button></div>
          {open && <JdReadingView r={r} />}<Foot meta={rev.data!.meta} stale={stale} /></div>}
    </Section>
  );
}

// ================================================================= a CV against the JD
export function FitReadingView({ r, engineScore }: { r: FitReading; engineScore?: number | null }) {
  const cmp = compareScores(engineScore, r.rubric_score);
  return (
    <div className="stack-s">
      <div className="ai-tiles">
        <div className="ai-tile main"><b>{r.rubric_score ?? '—'}</b><span>AI score from the checked rubric{r.band ? ` · ${r.band}` : ''}</span></div>
        <div className="ai-tile"><b>{r.holistic_score}</b><span>AI overall impression</span></div>
        {engineScore != null && <div className="ai-tile"><b>{engineScore}</b><span>built-in score</span></div>}
        <div className="ai-tile"><b style={{ fontSize: 16 }}>{r.confidence}</b><span>confidence</span></div>
      </div>
      {r.capped && <div className="banner warn small">Held down: {r.capped}.</div>}
      {r.disagreement && <div className="banner warn small">The AI’s overall impression ({r.holistic_score}) and its checked rubric ({r.rubric_score}) are far apart — read the criteria below before relying on either.</div>}
      {cmp && !cmp.agree && <div className="banner warn small">The built-in score ({engineScore}) and the AI rubric ({r.rubric_score}) differ by {cmp.gap} points. The reasons below show where they part ways.</div>}
      <div className="small">{r.summary}</div>
      <H>Criterion by criterion</H>
      <div className="stack-s">{r.criteria.map((c, i) => (
        <div key={i} className="small"><Chip tone={IMP[c.importance]}>{c.importance}</Chip> <Chip tone={VERD[c.verdict]}>{c.verdict}</Chip> <b>{c.criterion}</b>{c.note ? ` — ${c.note}` : ''}
          {c.claimed_verdict !== c.verdict && <span className="tiny muted"> (the AI said “{c.claimed_verdict}” but gave no quote that is in the CV)</span>}<Quote q={c.evidence} found={c.found} /></div>))}</div>
      {r.hidden_strengths.length > 0 && <><H>Strengths a keyword match would miss</H><List items={r.hidden_strengths.map((h) => <span>{h.point}<Quote q={h.evidence} found={h.found} /></span>)} /></>}
      {r.risks.length > 0 && <><H>Risks</H><List items={r.risks.map((k) => <span><Chip tone={SEV[k.severity]}>{k.severity}</Chip> <b>{k.risk}</b>{k.how_to_test ? <> — test it: <i>{k.how_to_test}</i></> : null}<Quote q={k.evidence} found={k.found} /></span>)} /></>}
      {r.gaps_not_in_cv.length > 0 && <><H>The CV does not say — establish on the call</H><List items={r.gaps_not_in_cv} /></>}
      <H>Career pattern</H><List items={[r.career_pattern.tenure && `Tenure: ${r.career_pattern.tenure}`, r.career_pattern.progression && `Progression: ${r.career_pattern.progression}`, r.career_pattern.scope && `Scope: ${r.career_pattern.scope}`].filter(Boolean) as string[]} />
      {r.motivation_hypotheses.length > 0 && <><H>Why they might move</H><List items={r.motivation_hypotheses} /></>}
    </div>
  );
}
export function CallGuideView({ g }: { g: CallGuide }) {
  const text = [`OPENING\n${g.opening}`, `HOOKS\n${g.hooks.map((h) => `- ${h}`).join('\n')}`, `QUESTIONS\n${g.questions.map((q, i) => `${i + 1}. ${q.question}\n   Why: ${q.why_ask}\n   Good: ${q.listen_for}\n   Worrying: ${q.red_flag_answer}`).join('\n')}`, `VERIFY\n${g.verify_facts.map((v) => `- ${v}`).join('\n')}`, `COMMERCIALS\n${[...g.commercials.ask_about, ...g.commercials.watch_outs].map((v) => `- ${v}`).join('\n')}`, `CLOSE\n${g.close}`].join('\n\n');
  return (
    <div className="stack-s">
      <div className="row"><b className="grow">How to open</b><Copy text={text} label="Call guide" /></div><div className="small">{g.opening}</div>
      {g.hooks.length > 0 && <><H>What will attract this person</H><List items={g.hooks} /></>}
      <H>Questions, in the order to ask them</H>
      {g.questions.map((q, i) => (<div key={i} className="ai-q small"><b>{i + 1}. {q.question}</b><div className="tiny muted">for: {q.targets} · tests: {q.why_ask}</div><div><Chip tone="green">good</Chip> {q.listen_for}</div><div><Chip tone="red">worrying</Chip> {q.red_flag_answer}</div></div>))}
      {g.verify_facts.length > 0 && <><H>Facts to confirm</H><List items={g.verify_facts} /></>}
      <H>Pay, notice and offers</H><List items={[...g.commercials.ask_about, ...g.commercials.watch_outs.map((w) => `Watch out: ${w}`)]} />
      {g.likely_objections.length > 0 && <><H>Likely objections</H><List items={g.likely_objections.map((o) => <span><b>{o.objection}</b> — {o.response}</span>)} /></>}
      <H>Closing the call</H><div className="small">{g.close}</div>
    </div>
  );
}

export function AiFitCard({ candidate, mandate, jdDoc, cv, criteria, findings, engineScore }: { candidate: Candidate; mandate: MandateRow; jdDoc: { id: string; path: string; file_name: string } | undefined; cv: { id: string; path: string; file_name: string } | null | undefined;
  criteria: { text: string; importance: string }[]; findings: ScreeningFinding[]; engineScore?: number | null }) {
  const { run, busy } = useAction(); const health = useHealth(); const [step, setStep] = useState('');
  const jdRev = useReview<JdReading>(mandate.id, 'jd'); const fitRev = useReview<FitReading>(mandate.id, 'fit', candidate.id); const callRev = useReview<CallGuide>(mandate.id, 'call', candidate.id);
  const rubric = mergeRubric(jdRev.data?.result, criteria); const said = findings.filter((f) => f.answer.trim());
  const fitKey = jdDoc && cv ? aiKey(jdDoc.id, cv.id, rubric.map((x) => `${x.criterion}~${x.importance}`).join('|'), said.map((f) => `${f.key}~${f.answer}`).sort().join('|')) : '';
  const staleFit = !!fitRev.data && fitRev.data.inputs_key !== fitKey; const staleCall = !!callRev.data && !!fitRev.data && callRev.data.inputs_key !== aiKey(fitRev.data.inputs_key);
  const ready = !!jdDoc && !!cv;

  async function deepRead() {
    if (!jdDoc || !cv) return;
    await run(async () => {
      setStep('Reading the job description and the CV…');
      const [jdText, cvText] = await Promise.all([textOf('jd', jdDoc), textOf('cv', cv)]);
      if (!jdText || jdText.trim().length < 80) throw new Error('The job description has no readable text.'); if (!cvText || cvText.trim().length < 80) throw new Error('The CV has no readable text (it may be a scan or a photo).');
      let jd = jdRev.data?.result ?? null; let jdKey = jdRev.data?.inputs_key;
      if (!jd) { // the rubric comes from the JD reading: make it first
        setStep('Step 1 of 2 — diagnosing the job description…'); const notes = (await api.comments({ mandateId: mandate.id })).filter((c) => !c.candidate_id).map((c) => c.body);
        const o = await runAi<JdReading>('jd', jdPayload(mandate, jdText, criteria, notes)); jdKey = aiKey(jdDoc.id, criteria.map((c) => `${c.text}~${c.importance}`).sort().join('|'));
        await api.saveAiReview('jd', mandate.id, null, jdKey, o.result, o.meta); jd = o.result;
      }
      const rb = mergeRubric(jd, criteria); const key = aiKey(jdDoc.id, cv.id, rb.map((x) => `${x.criterion}~${x.importance}`).join('|'), said.map((f) => `${f.key}~${f.answer}`).sort().join('|'));
      setStep(jdRev.data ? 'Reading the CV against the rubric…' : 'Step 2 of 2 — reading the CV against the rubric…');
      const out = await runAi<FitReading>('fit', fitPayload(mandate, candidate, jdText, cvText, rb, criteria, said.map((f) => ({ topic: f.topic, answer: f.answer }))));
      await api.saveAiReview('fit', mandate.id, candidate.id, key, out.result, out.meta);
    }, { success: 'AI deep read saved', invalidate: [['ai']] });
    setStep('');
  }
  async function prepareCall() {
    if (!jdDoc || !cv || !fitRev.data) return;
    await run(async () => {
      setStep('Preparing the call…'); const [jdText, cvText] = await Promise.all([textOf('jd', jdDoc), textOf('cv', cv)]); if (!jdText || !cvText) throw new Error('The documents have no readable text.');
      const out = await runAi<CallGuide>('call', callPayload(mandate, candidate, jdText, cvText, fitRev.data!.result));
      await api.saveAiReview('call', mandate.id, candidate.id, aiKey(fitRev.data!.inputs_key), out.result, out.meta);
    }, { success: 'Call guide saved', invalidate: [['ai']] });
    setStep('');
  }
  const loading = health.isLoading || fitRev.isLoading || jdRev.isLoading || callRev.isLoading;
  return (
    <div className="ai-card pad stack-s">
      <div className="row wrap"><b><Icon n="spark" size={15} /> AI deep read</b><span className="small muted grow">a second opinion beside the built-in score — nothing above is changed</span>
        {health.data?.ai && ready && <button className="btn sm primary" onClick={deepRead} disabled={busy} title={jdRev.data ? 'Uses one AI request' : 'Uses two AI requests: the job description first, then this CV'}>{busy ? <><span className="spinner" /> {step || 'Reading…'}</> : fitRev.data ? 'Run again' : 'Deep read this CV'}</button>}</div>
      {loading ? <Loading /> : !ready ? <div className="small muted">Needs a job description on the mandate and a CV on file.</div>
        : !fitRev.data ? (health.data?.ai ? <div className="small muted">{busy ? step : `Judges this CV against the job description criterion by criterion, with quotes from the CV, and finds what a keyword match would miss. ${jdRev.data ? 'Uses one AI request.' : 'Uses two AI requests (the job description is read first).'}`}</div> : <Off />)
        : <><FitReadingView r={fitRev.data.result} engineScore={engineScore} /><Foot meta={fitRev.data.meta} stale={staleFit} />
          <div className="row wrap" style={{ marginTop: 6 }}><b className="grow">Call preparation</b>{health.data?.ai && <button className="btn sm" onClick={prepareCall} disabled={busy} title="Uses one AI request">{busy && step === 'Preparing the call…' ? <><span className="spinner" /> Preparing…</> : callRev.data ? 'Prepare again' : 'Prepare the call'}</button>}</div>
          {callRev.data ? <><CallGuideView g={callRev.data.result} /><Foot meta={callRev.data.meta} stale={staleCall} /></> : <div className="small muted">Questions aimed at this candidate’s gaps and risks, what a good and a worrying answer sound like, and what to settle on pay and notice.</div>}</>}
    </div>
  );
}
