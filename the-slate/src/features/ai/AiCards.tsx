import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAction, useSettings, useToday } from '../../data/hooks';
import { aiKey, callNotesOf, callPayload, mergeRubric } from '../../domain/ai/payload';
import type { CallGuide, FitReading, JdReading } from '../../../supabase/functions/slate-ai/logic';
import type { Candidate, MandateRow, ScreeningFinding } from '../../domain/types';
import { Chip, Icon, Loading, Section } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/Confirm';
import { textOf } from './docText';
import { CallPlanView, FitReadingView as VisualRead } from './AiRead';
import { aiHealth, runAi } from './aiClient';
import { deepRead, fitBaseKeyOf, fitKeyOf, jdKeyOf, notesKeyOf, readJd } from './deepRead';
import { aiBlocks, reportFile } from '../fit/reportDocs';
import { saveBlob } from '../../lib/scorecard/save';
import { fmtDateTime } from '../../lib/time';

/** The AI reader (docs/AI.md): the one read of a candidate against a job description. It never changes a keyword or a mandate; results are kept and shared. */
type Review<T> = { id: string; inputs_key: string; result: T; meta: Record<string, unknown>; updated_at: string } | null;

function useHealth() { return useQuery({ queryKey: ['ai-health'], queryFn: aiHealth, staleTime: 300_000 }); }
function useReview<T>(mandateId: string, kind: 'jd' | 'fit' | 'call', candidateId?: string) {
  return useQuery({ queryKey: ['ai', kind, mandateId, candidateId ?? null], queryFn: () => api.aiReview(mandateId, kind, candidateId ?? null) as Promise<Review<T>> });
}
const Off = () => <div className="small muted">The AI reader is not switched on yet. (Owner: see docs/AI.md.)</div>;
const Quote = ({ q, found, source }: { q: string; found: boolean; source?: 'cv' | 'call' | null }) => (q ? <div className={`ai-quote ${found ? '' : 'off'}`} title={found ? (source === 'call' ? 'Found in your call notes' : 'Found in the document') : 'Not found in the documents: treat with care'}>{found ? '✓' : '⚠'} {found && source === 'call' ? <b>your call: </b> : null}“{q}”</div> : null);
const IMP = { must: 'gold', important: 'info', nice: undefined } as const;

function Copy({ text, label }: { text: string; label: string }) {
  const toast = useToast();
  return <button className="btn xs" type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); toast.ok(`${label} copied`); } catch { toast.warn('Copy failed — select the text and copy it.'); } }}><Icon n="copy" size={12} /> Copy</button>;
}
const Foot = ({ stale }: { meta: Record<string, unknown>; stale: boolean }) => (stale ? <div className="tiny muted" style={{ marginTop: 8 }}><Chip tone="amber">out of date — run again</Chip></div> : null);

// ================================================================= the job description
type JdPane = 'must' | 'problems' | 'implied' | 'where' | 'rubric' | 'ask';
/** The AI's read of the job description, as a picture first: the headline and seniority, six numbers that are also the tabs, and ONE pane open at a time in an even grid — so the page never grows by a screen. */
export function JdReadingView({ r }: { r: JdReading }) {
  const [pane, setPane] = useState<JdPane>('must');
  const tabs: { k: JdPane; label: string; n: number; icon: string; tone?: string }[] = [
    { k: 'must', label: 'Must-haves', n: r.must_haves.length, icon: 'target' }, { k: 'problems', label: 'Problems', n: r.red_flags.length, icon: 'flag', tone: r.red_flags.length ? 'warn' : undefined },
    { k: 'implied', label: 'Unwritten', n: r.hidden_requirements.length, icon: 'bulb' }, { k: 'where', label: 'Where to look', n: r.talent_pools.length, icon: 'pin' },
    { k: 'rubric', label: 'Rubric', n: r.screening_rubric.length, icon: 'list' }, { k: 'ask', label: 'Ask the manager', n: r.questions_for_hiring_manager.length, icon: 'help' },
  ];
  const Card = ({ children, tone }: { children: ReactNode; tone?: string }) => <div className={`ai-mini ${tone ?? ''}`}>{children}</div>;
  return (
    <div className="stack-s ai-jd" data-testid="jd-read">
      <div className="ai-jd-hero"><span className="ai-jd-i"><Icon n="brief" size={20} /></span><div className="grow"><div className="bold ai-clamp">{r.headline}</div><div className="small muted ai-clamp">{r.role_in_plain_words}</div></div>
        <span className="chip gold" title={r.seniority_read.note || undefined}>{r.seniority_read.level}</span></div>
      <div className="ai-tabs" role="tablist" aria-label="What the AI found in the job description">
        {tabs.map((t) => <button key={t.k} type="button" role="tab" aria-selected={pane === t.k} className={`ai-tab ${pane === t.k ? 'on' : ''} ${t.tone ?? ''}`} onClick={() => setPane(t.k)}><Icon n={t.icon} size={14} /><span>{t.label}</span><b>{t.n}</b></button>)}
      </div>
      <div className="ai-cards" role="tabpanel">
        {pane === 'must' && <>{r.must_haves.map((m, i) => <Card key={`m${i}`}><b>{m.item}</b><div className="small muted">{m.why}</div><Quote q={m.quote} found={m.found} /></Card>)}
          {r.nice_to_haves.length > 0 && <Card tone="soft"><div className="tiny muted">Nice to have</div><div className="row wrap" style={{ gap: 4 }}>{r.nice_to_haves.map((m, i) => <Chip key={i}>{m.item}</Chip>)}</div></Card>}
          {!r.must_haves.length && <div className="small muted">None found.</div>}<Card tone="soft"><div className="tiny muted">Seniority</div><div className="small">{r.seniority_read.level}{r.seniority_read.note ? ` — ${r.seniority_read.note}` : ''}</div><Quote q={r.seniority_read.evidence} found={true} /></Card></>}
        {pane === 'problems' && (r.red_flags.length ? r.red_flags.map((f, i) => <Card key={i} tone="warn"><Chip tone="amber">{f.issue}</Chip><div className="small">{f.detail}</div><Quote q={f.quote} found={f.found} /></Card>) : <div className="small muted">No problems found in this job description.</div>)}
        {pane === 'implied' && (r.hidden_requirements.length ? r.hidden_requirements.map((h, i) => <Card key={i}><b>{h.item}</b><div className="small muted">{h.reasoning}</div></Card>) : <div className="small muted">Nothing unwritten stands out.</div>)}
        {pane === 'where' && (r.talent_pools.length ? r.talent_pools.map((t, i) => <Card key={i}><div><Chip tone={t.kind === 'company' ? 'purple' : 'info'}>{t.kind}</Chip> <b>{t.value}</b></div><div className="small muted">{t.why}</div></Card>) : <div className="small muted">None.</div>)}
        {pane === 'rubric' && <>{r.screening_rubric.map((c, i) => <Card key={i}><div><Chip tone={IMP[c.importance]}>{c.importance}</Chip> <b>{c.criterion}</b></div><div className="small muted">{c.how_to_verify}</div></Card>)}
          <div className="tiny muted ai-cards-note">Screening rubric (what every CV is judged against)</div></>}
        {pane === 'ask' && (r.questions_for_hiring_manager.length ? r.questions_for_hiring_manager.map((q, i) => <Card key={i}><span className="small">{q}</span></Card>) : <div className="small muted">Nothing to ask.</div>)}
      </div>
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
        : <div className="stack-s"><div className="row">{!open && <span className="small grow">{r.headline}</span>}{open && <span className="grow" />}<button className="btn xs" onClick={() => setOpen((o) => !o)}>{open ? 'Hide the full read' : 'Show the full read'}</button></div>
          {open && <JdReadingView r={r} />}<Foot meta={rev.data!.meta} stale={stale} /></div>}
    </Section>
  );
}

// ================================================================= a CV against the JD
const quoteOf = (q: { evidence: string; found: boolean; source?: 'cv' | 'call' | null }) => <Quote q={q.evidence} found={q.found} source={q.source ?? (q.found ? 'cv' : null)} />;
/** The AI read of one CV against one job description, drawn as a picture first (AiRead.tsx). */
export const FitReadingView = ({ r, who }: { r: FitReading; who: string }) => <VisualRead r={r} who={who} quote={quoteOf} />;
/** The call plan: short, in order, with the things to do. */
export function CallGuideView({ g }: { g: CallGuide }) {
  const text = [`WHAT TO DO\n${(g.actions ?? []).map((a) => `- ${a}`).join('\n')}`, `OPENING\n${g.opening}`, `QUESTIONS\n${g.questions.map((q, i) => `${i + 1}. ${q.question}\n   Good: ${q.listen_for}\n   Worrying: ${q.red_flag_answer}`).join('\n')}`, `PAY AND NOTICE\n${[...g.commercials.ask_about, ...g.commercials.watch_outs].map((v) => `- ${v}`).join('\n')}`].join('\n\n');
  return <CallPlanView g={g} copy={<Copy text={text} label="Call plan" />} />;
}

const AUTO_KEY = 'slate.ai.autoUpdate';
const readAuto = () => { try { return localStorage.getItem(AUTO_KEY) !== 'off'; } catch { return true; } };

export function AiFitCard({ candidate, mandate, jdDoc, cv, criteria, findings }: { candidate: Candidate; mandate: MandateRow; jdDoc: { id: string; path: string; file_name: string } | undefined; cv: { id: string; path: string; file_name: string } | null | undefined;
  criteria: { text: string; importance: string }[]; findings: ScreeningFinding[] }) {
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
    await run(async () => { await deepRead({ mandate, jdDoc, criteria, candidateId: candidate.id, today, step: setStep }); }, { success: 'AI read saved', invalidate: [['ai']] });
    setStep('');
  }
  // When a call finding or comment is added while this page is open, refresh the AI read by itself a few seconds later (several notes in a row give one refresh, one request).
  const readRef = useRef(read); readRef.current = read; const go = useRef({ on: false, busy: false, has: false, stale: false }); go.current = { on: auto && !!health.data?.ai && ready, busy, has: !!fitRev.data, stale: staleFit };
  const seen = useRef<string | null>(null); const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (fitRev.isLoading || comments.isLoading) return;
    if (seen.current === null) { seen.current = notesKey; return; } // the first look only records where things stand: a change made earlier shows the banner instead
    if (seen.current === notesKey) return; seen.current = notesKey;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { if (go.current.on && go.current.has && go.current.stale && !go.current.busy) void readRef.current(); }, 6000);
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
    const f = reportFile(candidate.name, mandate.title, aiBlocks(fitRev.data.result, { who: candidate.name, mandate: mandate.title, company: mandate.company_name ?? undefined, readOn: fmtDateTime(fitRev.data.updated_at, settings.timezone) }));
    saveBlob(f.name, new Blob([f.bytes as BlobPart], { type: 'application/pdf' }));
  }
  const loading = health.isLoading || fitRev.isLoading || jdRev.isLoading || callRev.isLoading;
  return (
    <div className="ai-card pad stack-s">
      <div className="row wrap"><b><Icon n="spark" size={15} /> AI read</b><span className="small muted grow">the CV against the job description, criterion by criterion</span>
        {fitRev.data && <button className="btn sm" onClick={download} title="Download the short report as a PDF (no call preparation)" aria-label="Download the AI read as a PDF"><Icon n="download" size={13} /> PDF</button>}
        {health.data?.ai && ready && <button className="btn sm primary" onClick={read} disabled={busy} title={jdRev.data ? 'Uses one AI request' : 'Uses two AI requests: the job description first, then this CV'}>{busy ? <><span className="spinner" /> {step || 'Reading…'}</> : fitRev.data ? 'Run again' : 'Read this CV with AI'}</button>}</div>
      {fitRev.data && staleFit && !busy && <div className="banner warn small" role="status" data-testid="ai-stale">
        <div>{notesOnly ? <><b>Your call notes changed</b> since this AI read was made, so it does not include them yet.{auto && health.data?.ai ? ' It updates by itself a few seconds after your last note.' : ''}</> : <><b>Out of date.</b> The CV, the job description or the rubric changed since this AI read was made.</>}</div>
        {health.data?.ai && ready && <button className="btn sm primary" onClick={read} disabled={busy}>Update the AI read now</button>}</div>}
      {loading ? <Loading /> : !ready ? <div className="small muted">Needs a job description on the mandate and a CV on file.</div>
        : !fitRev.data ? (health.data?.ai ? <div className="small muted">{busy ? step : `Judges this CV against the job description criterion by criterion, with quotes from the CV and from your call notes, and finds what a keyword match would miss. ${jdRev.data ? 'Uses one AI request.' : 'Uses two AI requests (the job description is read first).'}`}</div> : <Off />)
        : <><FitReadingView r={fitRev.data.result} who={candidate.name} /><Foot meta={fitRev.data.meta} stale={staleFit} />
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
    if (!(await confirm({ title: `Read ${todo.length} CV${todo.length === 1 ? '' : 's'} with the AI?`, body: `This uses about ${requests} AI request${requests === 1 ? '' : 's'}${jdRev.data ? '' : ' (two of them to read the job description first)'} and takes about ${Math.max(1, Math.round(todo.length * 0.75))} minute${todo.length > 1 ? 's' : ''}; keep this page open. Each one uses part of the day's AI allowance. It stops at the first problem; nothing already stored is changed.`, confirm: 'Read them' }))) return;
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
