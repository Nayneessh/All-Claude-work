import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAction, useSettings, useToday } from '../../data/hooks';
import { aiKey, callNotesOf, callPayload, compareScores, mergeRubric, missingMusts, shownConfidence } from '../../domain/ai/payload';
import type { CallGuide, FitReading, JdReading } from '../../../supabase/functions/slate-ai/logic';
import type { Candidate, MandateRow, ScreeningFinding } from '../../domain/types';
import { Chip, Icon, Loading, Section } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/Confirm';
import { textOf } from '../fit/scoring';
import { aiHealth, runAi } from './aiClient';
import { deepRead, fitBaseKeyOf, fitKeyOf, jdKeyOf, notesKeyOf, readJd } from './deepRead';
import { aiBlocks, reportFile } from '../fit/reportDocs';
import { saveBlob } from '../../lib/scorecard/save';
import { fmtDateTime } from '../../lib/time';

/** The AI reader (docs/AI.md): a second, deeper opinion beside the built-in screening. It never changes a stored score, keyword or mandate; results are kept and shared. */
const NOTE = 'Names, phone numbers, e-mail addresses and links are removed before anything is sent. Every quote below is checked against the document; one that is not really in it is marked and cannot raise a score.';
type Review<T> = { id: string; inputs_key: string; result: T; meta: Record<string, unknown>; updated_at: string } | null;

function useHealth() { return useQuery({ queryKey: ['ai-health'], queryFn: aiHealth, staleTime: 300_000 }); }
function useReview<T>(mandateId: string, kind: 'jd' | 'fit' | 'call', candidateId?: string) {
  return useQuery({ queryKey: ['ai', kind, mandateId, candidateId ?? null], queryFn: () => api.aiReview(mandateId, kind, candidateId ?? null) as Promise<Review<T>> });
}
const Off = () => <div className="small muted">The AI reader is not switched on yet — the built-in screening above works as before. (Owner: see docs/AI.md.)</div>;
const Quote = ({ q, found, source }: { q: string; found: boolean; source?: 'cv' | 'call' | null }) => (q ? <div className={`ai-quote ${found ? '' : 'off'}`} title={found ? (source === 'call' ? 'Found in your call notes' : 'Found in the document') : 'Not found in the documents: treat with care'}>{found ? '✓' : '⚠'} {found && source === 'call' ? <b>your call: </b> : null}“{q}”</div> : null);
const List = ({ items }: { items: ReactNode[] }) => (items.length ? <ul className="ai-list small">{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : <div className="small muted">None.</div>);
const H = ({ children }: { children: ReactNode }) => <div className="bold small" style={{ marginTop: 10 }}>{children}</div>;
const IMP = { must: 'gold', important: 'info', nice: undefined } as const; const VERD = { meets: 'green', partly: 'amber', missing: 'red', unclear: undefined } as const;
const SEV = { high: 'red', medium: 'amber', low: undefined } as const;

function Copy({ text, label }: { text: string; label: string }) {
  const toast = useToast();
  return <button className="btn xs" type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); toast.ok(`${label} copied`); } catch { toast.warn('Copy failed — select the text and copy it.'); } }}><Icon n="copy" size={12} /> Copy</button>;
}
const Foot = ({ meta, stale }: { meta: Record<string, unknown>; stale: boolean }) => (
  <div className="tiny muted" style={{ marginTop: 8 }}>{stale && <Chip tone="amber">out of date — run again</Chip>} Read by {String(meta.model ?? 'AI')}{Number(meta.unverified) > 0 ? ` · ${meta.unverified} quote(s) not found in the document` : ''}{meta.repaired ? ` · corrected once${Array.isArray(meta.repair_errors) && meta.repair_errors.length ? ` (${(meta.repair_errors as string[]).slice(0, 2).join(' ')})` : ''}` : ''}. {NOTE}</div>
);

// ================================================================= the job description
export function JdReadingView({ r }: { r: JdReading }) {
  return (
    <div className="stack-s">
      <div className="bold">{r.headline}</div><div className="small">{r.role_in_plain_words}</div>
      <div className="small"><b>Seniority read:</b> {r.seniority_read.level}{r.seniority_read.note ? ` — ${r.seniority_read.note}` : ''}<Quote q={r.seniority_read.evidence} found={true} /></div>
      {r.red_flags.length > 0 && <><H>Problems with this JD</H><List items={r.red_flags.map((f) => <span><Chip tone="amber">{f.issue}</Chip> {f.detail}<Quote q={f.quote} found={f.found} /></span>)} /></>}
      <H>Must-haves</H><List items={r.must_haves.map((m) => <span><b>{m.item}</b> — {m.why}<Quote q={m.quote} found={m.found} /></span>)} />
      {r.nice_to_haves.length > 0 && <><H>Nice to have</H><List items={r.nice_to_haves.map((m) => <span>{m.item}<Quote q={m.quote} found={m.found} /></span>)} /></>}
      {r.hidden_requirements.length > 0 && <><H>Not written, but implied</H><List items={r.hidden_requirements.map((h) => <span><b>{h.item}</b> — {h.reasoning}</span>)} /></>}
      <H>Where to look</H><List items={r.talent_pools.map((t) => <span><Chip tone={t.kind === 'company' ? 'purple' : 'info'}>{t.kind}</Chip> <b>{t.value}</b> — {t.why}</span>)} />
      <H>Screening rubric (what every CV is judged against)</H>
      <List items={r.screening_rubric.map((c) => <span><Chip tone={IMP[c.importance]}>{c.importance}</Chip> <b>{c.criterion}</b> — {c.how_to_verify}</span>)} />
      {r.questions_for_hiring_manager.length > 0 && <><H>Ask the hiring manager</H><List items={r.questions_for_hiring_manager} /></>}
    </div>
  );
}

type JdDoc = { id: string; path: string; file_name: string } | undefined;
/** Reading the job description with the AI: the stored result, and the action that makes it. Used by two cards that share one result. */
function useJdReading(mandate: MandateRow, jdDoc: JdDoc, criteria: { text: string; importance: string }[]) {
  const { run, busy } = useAction(); const today = useToday(); const health = useHealth(); const rev = useReview<JdReading>(mandate.id, 'jd');
  const stale = !!rev.data && !!jdDoc && rev.data.inputs_key !== jdKeyOf(jdDoc.id, criteria);
  const analyse = async () => { if (jdDoc) await run(async () => { await readJd(mandate, jdDoc, criteria, today); }, { success: 'AI read of the job description saved', invalidate: [['ai']] }); };
  return { rev, health, busy, stale, analyse };
}

const KW_GROUPS = (k: JdReading['keywords']): [string, string[]][] => [['Titles to search', k.titles], ['Must-have skills', k.must_skills], ['Adjacent skills (same ability, other words)', k.adjacent_skills], ['Tools, standards, regulations', k.tools_and_standards], ['Target employers', k.target_companies], ['Leave out', k.exclude]];

/** The AI's search language, shown right under the built-in "Suggested search keywords": real titles, adjacent skills, named employers, words to leave out, ready-to-paste Boolean strings. */
export function AiKeywordsCard({ mandate, jdDoc, criteria }: { mandate: MandateRow; jdDoc: JdDoc; criteria: { text: string; importance: string }[] }) {
  const { rev, health, busy, stale, analyse } = useJdReading(mandate, jdDoc, criteria); const r = rev.data?.result;
  if (!jdDoc || rev.isLoading || health.isLoading) return null; if (!r && !health.data?.ai) return null;
  return (
    <Section title={<><Icon n="spark" size={15} /> AI search keywords</>} sub="read from the whole job description — titles, employers, adjacent skills"
      actions={health.data?.ai ? <button className="btn sm primary" onClick={analyse} disabled={busy} title="Uses two AI requests">{busy ? <><span className="spinner" /> Reading… up to 2 minutes</> : r ? 'Run again' : 'Improve with AI'}</button> : undefined}>
      {!r ? <div className="small muted">The built-in keywords above come from word matching. The AI reads the job description the way a search consultant does and adds the titles people actually hold, the adjacent skills, the employers to look at and ready-to-paste Boolean search strings. Uses two AI requests.</div>
        : <div className="stack-s">{stale && <Chip tone="amber">out of date — run again</Chip>}
          <div className="ai-cols">{KW_GROUPS(r.keywords).filter(([, v]) => v.length).map(([label, v]) => (
            <div key={label}><div className="row"><span className="tiny muted grow">{label}</span><Copy text={v.join(', ')} label={label} /></div><div className="row wrap" style={{ gap: 4 }}>{v.map((x) => <Chip key={x}>{x}</Chip>)}</div></div>))}</div>
          {r.boolean_strings.map((b, i) => <div key={i} className="row"><code className="small grow" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{b}</code><Copy text={b} label="Search string" /></div>)}</div>}
    </Section>
  );
}

export function AiJdCard({ mandate, jdDoc, criteria }: { mandate: MandateRow; jdDoc: JdDoc; criteria: { text: string; importance: string }[] }) {
  const { rev, health, busy, stale, analyse } = useJdReading(mandate, jdDoc, criteria); const [open, setOpen] = useState(false);
  const r = rev.data?.result;
  return (
    <Section title={<><Icon n="spark" size={15} /> AI read of the job description</>} sub="a second opinion — the built-in keywords above are unchanged"
      actions={health.data?.ai && jdDoc ? <button className="btn sm primary" onClick={analyse} disabled={busy} title="Uses two AI requests">{busy ? <><span className="spinner" /> Reading… up to 2 minutes</> : r ? 'Run again' : 'Analyse with AI'}</button> : undefined}>
      {rev.isLoading || health.isLoading ? <Loading /> : !jdDoc ? <div className="small muted">Upload the job description first.</div>
        : !r ? (health.data?.ai ? <div className="small muted">Finds what a keyword scan misses: the real seniority, what is implied but unwritten, contradictions that will cost weeks, where the right people sit, ready-to-paste search strings and a rubric to judge every CV against. Uses two AI requests.</div> : <Off />)
        : <div className="stack-s"><div className="row"><span className="small grow">{r.headline}</span><button className="btn xs" onClick={() => setOpen((o) => !o)}>{open ? 'Hide the full read' : 'Show the full read'}</button></div>
          {open && <JdReadingView r={r} />}<Foot meta={rev.data!.meta} stale={stale} /></div>}
    </Section>
  );
}

// ================================================================= a CV against the JD
export function FitReadingView({ r, engineScore }: { r: FitReading; engineScore?: number | null }) {
  const cmp = compareScores(engineScore, r.rubric_score); const conf = shownConfidence(r.confidence, engineScore, r.rubric_score);
  return (
    <div className="stack-s">
      <div className="ai-tiles">
        <div className="ai-tile main"><b>{r.rubric_score ?? '—'}</b><span>AI score from the checked rubric{r.band ? ` · ${r.band}` : ''}</span></div>
        <div className="ai-tile"><b>{r.holistic_score}</b><span>AI overall impression</span></div>
        {engineScore != null && <div className="ai-tile"><b>{engineScore}</b><span>built-in score</span></div>}
        <div className="ai-tile" title={r.confidence_note ?? 'How sure the AI is of this read — not how good the candidate is.'}><b style={{ fontSize: 16 }} data-testid="ai-confidence">{conf.level}</b><span>confidence in this read{conf.cappedBy ? ' · held down' : ''}</span></div>
      </div>
      <div className="tiny muted ai-conf" data-testid="ai-confidence-note">{r.confidence_note ?? 'Confidence is how well the evidence supports this read — not how good the candidate is. A weak match can be read with high confidence.'}{(r.from_call ?? 0) > 0 ? ` ${r.from_call} criteri${r.from_call === 1 ? 'on rests' : 'a rest'} on your call notes.` : ''}{conf.cappedBy ? <> <b>Held down to {conf.level}: </b>{conf.cappedBy}.</> : null}</div>
      {r.capped && <div className="banner warn small">Held down: {r.capped}.</div>}
      {r.disagreement && <div className="banner warn small">The AI’s overall impression ({r.holistic_score}) and its checked rubric ({r.rubric_score}) are far apart — read the criteria below before relying on either.</div>}
      {cmp && !cmp.agree && <div className="banner warn small"><div>The built-in score ({engineScore}) and the AI rubric ({r.rubric_score}) differ by {cmp.gap} points.{missingMusts(r.criteria).length > 0 ? <> The AI found {missingMusts(r.criteria).length === 1 ? 'a must-have' : 'must-haves'} missing: <b>{missingMusts(r.criteria).slice(0, 4).join('; ')}</b>.</> : ' '} The reasons below show where they part ways.</div></div>}
      <div className="small">{r.summary}</div>
      <H>Criterion by criterion</H>
      <div className="stack-s">{r.criteria.map((c, i) => (
        <div key={i} className="small"><Chip tone={IMP[c.importance]}>{c.importance}</Chip> <Chip tone={VERD[c.verdict]}>{c.verdict}</Chip> <b>{c.criterion}</b>{c.note ? ` — ${c.note}` : ''}
          {c.claimed_verdict !== c.verdict && <span className="tiny muted"> (the AI said “{c.claimed_verdict}” but gave no quote that is in the CV or your call notes)</span>}<Quote q={c.evidence} found={c.found} source={c.source ?? (c.found ? 'cv' : null)} /></div>))}</div>
      {r.hidden_strengths.length > 0 && <><H>Strengths a keyword match would miss</H><List items={r.hidden_strengths.map((h) => <span>{h.point}<Quote q={h.evidence} found={h.found} source={h.source ?? (h.found ? 'cv' : null)} /></span>)} /></>}
      {r.risks.length > 0 && <><H>Risks</H><List items={r.risks.map((k) => <span><Chip tone={SEV[k.severity]}>{k.severity}</Chip> <b>{k.risk}</b>{k.how_to_test ? <> — test it: <i>{k.how_to_test}</i></> : null}<Quote q={k.evidence} found={k.found} source={k.source ?? (k.found ? 'cv' : null)} /></span>)} /></>}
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

const AUTO_KEY = 'slate.ai.autoUpdate';
const readAuto = () => { try { return localStorage.getItem(AUTO_KEY) !== 'off'; } catch { return true; } };

export function AiFitCard({ candidate, mandate, jdDoc, cv, criteria, findings, engineScore }: { candidate: Candidate; mandate: MandateRow; jdDoc: { id: string; path: string; file_name: string } | undefined; cv: { id: string; path: string; file_name: string } | null | undefined;
  criteria: { text: string; importance: string }[]; findings: ScreeningFinding[]; engineScore?: number | null }) {
  const { run, busy } = useAction(); const today = useToday(); const health = useHealth(); const [step, setStep] = useState(''); const { settings } = useSettings();
  const jdRev = useReview<JdReading>(mandate.id, 'jd'); const fitRev = useReview<FitReading>(mandate.id, 'fit', candidate.id); const callRev = useReview<CallGuide>(mandate.id, 'call', candidate.id);
  // the recruiter's own comments on this candidate (call notes, a pasted transcript) are evidence too; the key is shared with the candidate page, so a new comment shows up here at once
  const comments = useQuery({ queryKey: ['cand-detail', 'comments', candidate.id], queryFn: () => api.comments({ candidateId: candidate.id }) });
  const rubric = mergeRubric(jdRev.data?.result, criteria); const said = findings.filter((f) => f.answer.trim()); const notes = callNotesOf(comments.data ?? [], candidate.id, mandate.id);
  const fitKey = jdDoc && cv ? fitKeyOf(jdDoc.id, cv.id, rubric, said, notes) : ''; const baseKey = jdDoc && cv ? fitBaseKeyOf(jdDoc.id, cv.id, rubric) : ''; const notesKey = notesKeyOf(said, notes);
  const staleFit = !!fitRev.data && fitRev.data.inputs_key !== fitKey; const staleCall = !!callRev.data && !!fitRev.data && callRev.data.inputs_key !== aiKey(fitRev.data.inputs_key);
  // only the call notes changed (not the CV, the job description or the rubric): the read can be refreshed on its own
  const notesOnly = staleFit && !!baseKey && fitRev.data?.meta.base_key === baseKey && fitRev.data?.meta.notes_key !== notesKey;
  const ready = !!jdDoc && !!cv; const [auto, setAuto] = useState(readAuto);

  async function read() {
    if (!jdDoc || !cv) return;
    await run(async () => { await deepRead({ mandate, jdDoc, criteria, candidateId: candidate.id, today, step: setStep }); }, { success: 'AI deep read saved', invalidate: [['ai']] });
    setStep('');
  }
  // When a call finding or comment is added while this page is open, refresh the AI read by itself a few seconds later (several notes in a row give one refresh, one request).
  const readRef = useRef(read); readRef.current = read; const go = useRef({ on: false, busy: false, has: false }); go.current = { on: auto && !!health.data?.ai && ready, busy, has: !!fitRev.data };
  const seen = useRef<string | null>(null); const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (fitRev.isLoading || comments.isLoading) return;
    if (seen.current === null) { seen.current = notesKey; return; } // the first look only records where things stand: a change made earlier shows the banner instead
    if (seen.current === notesKey) return; seen.current = notesKey;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { if (go.current.on && go.current.has && !go.current.busy) void readRef.current(); }, 6000);
  }, [notesKey, fitRev.isLoading, comments.isLoading]);
  const toggleAuto = (on: boolean) => { setAuto(on); try { localStorage.setItem(AUTO_KEY, on ? 'on' : 'off'); } catch { /* private mode */ } };

  async function prepareCall() {
    if (!jdDoc || !cv || !fitRev.data) return;
    await run(async () => {
      setStep('Preparing the call…'); const [jdText, cvText] = await Promise.all([textOf('jd', jdDoc), textOf('cv', cv)]); if (!jdText || !cvText) throw new Error('The documents have no readable text.');
      const out = await runAi<CallGuide>('call', callPayload(mandate, candidate, jdText, cvText, fitRev.data!.result, today));
      await api.saveAiReview('call', mandate.id, candidate.id, aiKey(fitRev.data!.inputs_key), out.result, out.meta);
    }, { success: 'Call guide saved', invalidate: [['ai']] });
    setStep('');
  }
  function download() {
    if (!fitRev.data) return;
    const f = reportFile('ai', candidate.name, mandate.title, aiBlocks(fitRev.data.result, { who: candidate.name, mandate: mandate.title, engineScore, model: String(fitRev.data.meta.model ?? ''), readOn: fmtDateTime(fitRev.data.updated_at, settings.timezone), guide: callRev.data?.result ?? null }));
    saveBlob(f.name, new Blob([f.bytes as BlobPart], { type: 'application/pdf' }));
  }
  const loading = health.isLoading || fitRev.isLoading || jdRev.isLoading || callRev.isLoading;
  return (
    <div className="ai-card pad stack-s">
      <div className="row wrap"><b><Icon n="spark" size={15} /> AI deep read</b><span className="small muted grow">a second opinion beside the built-in score — nothing there is changed</span>
        {fitRev.data && <button className="btn sm" onClick={download} title="Download the full AI deep read as a PDF" aria-label="Download the AI deep read as a PDF"><Icon n="download" size={13} /> PDF</button>}
        {health.data?.ai && ready && <button className="btn sm primary" onClick={read} disabled={busy} title={jdRev.data ? 'Uses one AI request' : 'Uses two AI requests: the job description first, then this CV'}>{busy ? <><span className="spinner" /> {step || 'Reading…'}</> : fitRev.data ? 'Run again' : 'Deep read this CV'}</button>}</div>
      {fitRev.data && staleFit && !busy && <div className="banner warn small" role="status" data-testid="ai-stale">
        <div>{notesOnly ? <><b>Your call notes changed</b> since this AI read was made, so it does not include them yet.{auto && health.data?.ai ? ' It updates by itself a few seconds after your last note.' : ''}</> : <><b>Out of date.</b> The CV, the job description or the rubric changed since this AI read was made.</>}</div>
        {health.data?.ai && ready && <button className="btn sm primary" onClick={read} disabled={busy}>Update the AI read now</button>}</div>}
      {loading ? <Loading /> : !ready ? <div className="small muted">Needs a job description on the mandate and a CV on file.</div>
        : !fitRev.data ? (health.data?.ai ? <div className="small muted">{busy ? step : `Judges this CV against the job description criterion by criterion, with quotes from the CV and from your call notes, and finds what a keyword match would miss. ${jdRev.data ? 'Uses one AI request.' : 'Uses two AI requests (the job description is read first).'}`}</div> : <Off />)
        : <><FitReadingView r={fitRev.data.result} engineScore={engineScore} /><Foot meta={fitRev.data.meta} stale={staleFit} />
          {health.data?.ai && <label className="tiny muted row" style={{ gap: 6 }}><input type="checkbox" checked={auto} onChange={(e) => toggleAuto(e.target.checked)} /> Update this read by itself when I add call notes (uses one AI request each time)</label>}
          <div className="row wrap" style={{ marginTop: 6 }}><b className="grow">Call preparation</b>{health.data?.ai && <button className="btn sm" onClick={prepareCall} disabled={busy} title="Uses one AI request">{busy && step === 'Preparing the call…' ? <><span className="spinner" /> Preparing…</> : callRev.data ? 'Prepare again' : 'Prepare the call'}</button>}</div>
          {callRev.data ? <><CallGuideView g={callRev.data.result} /><Foot meta={callRev.data.meta} stale={staleCall} /></> : <div className="small muted">Questions aimed at this candidate’s gaps and risks, what a good and a worrying answer sound like, and what to settle on pay and notice.</div>}</>}
    </div>
  );
}

// ================================================================= the candidates of a mandate
/** The AI score of one candidate, as a small chip for the candidates table. */
export function AiScoreChip({ score, band, stale }: { score: number | null | undefined; band?: string | null; stale?: boolean }) {
  if (score == null) return <span className="muted tiny">—</span>;
  const tone = band === 'strong' ? 'green' : band === 'good' ? 'info' : band === 'partial' ? 'amber' : 'red';
  return <Chip tone={tone} title={stale ? 'The AI read is out of date — open the candidate and run it again' : `AI score from the checked rubric · ${band ?? ''}`}>{score}{stale ? ' ⟲' : ''}</Chip>;
}

/** "Read the rest with AI": deep-reads, one after another, the candidates of a mandate who have a CV and no AI read yet. Stops at the first problem; says how many requests it will use. */
export function AiBulkBar({ mandate, jdDoc, criteria, todo, done, total }: { mandate: MandateRow; jdDoc: JdDoc; criteria: { text: string; importance: string }[]; todo: { id: string; name: string }[]; done: number; total: number }) {
  const health = useHealth(); const confirm = useConfirm(); const toast = useToast(); const today = useToday(); const { run } = useAction();
  const [prog, setProg] = useState<{ n: number; of: number; who: string } | null>(null); const stop = useRef(false);
  const jdRev = useReview<JdReading>(mandate.id, 'jd');
  if (!health.data?.ai || !jdDoc || total === 0) return null;
  const requests = todo.length + (jdRev.data ? 0 : 2);
  async function go() {
    if (!jdDoc || !todo.length) return;
    if (!(await confirm({ title: `Read ${todo.length} CV${todo.length === 1 ? '' : 's'} with the AI?`, body: `This uses about ${requests} AI request${requests === 1 ? '' : 's'}${jdRev.data ? '' : ' (two of them to read the job description first)'} and takes about ${Math.max(1, Math.round(todo.length * 0.75))} minute${todo.length > 1 ? 's' : ''}; keep this page open. Free models allow 50 requests a day (1,000 once you have ever bought $10 of OpenRouter credit). It stops at the first problem; nothing already stored is changed.`, confirm: 'Read them' }))) return;
    stop.current = false; let ok = 0;
    for (let i = 0; i < todo.length && !stop.current; i++) {
      setProg({ n: i + 1, of: todo.length, who: todo[i].name });
      const r = await run(async () => { await deepRead({ mandate, jdDoc, criteria, candidateId: todo[i].id, today }); return true; }, { invalidate: [['ai']] }); if (!r) break; ok++;
    }
    setProg(null); if (ok) toast.ok(`AI deep read finished for ${ok} candidate${ok === 1 ? '' : 's'}`);
  }
  return (
    <div className="ai-card pad row wrap small" role="status">
      <Icon n="spark" size={15} /><span className="grow"><b>AI deep read:</b> {done} of {total} candidates with a CV read{prog ? <> · reading {prog.n} of {prog.of} — {prog.who}…</> : null}</span>
      {prog ? <button className="btn xs" onClick={() => { stop.current = true; }}>Stop after this one</button>
        : todo.length > 0 ? <button className="btn sm primary" onClick={go} title={`About ${requests} AI requests`}>Read the other {todo.length} with AI</button> : <span className="muted">all read</span>}
    </div>
  );
}
