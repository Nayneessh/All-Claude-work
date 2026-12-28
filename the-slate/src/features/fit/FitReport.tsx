import { useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAction, useSettings } from '../../data/hooks';
import { screeningSheet, storedReading } from '../../domain/scoring';
import { readProfile, type ProfileRead } from '../../domain/scoring/profile';
import type { FitScoreFull, ScreeningFinding } from '../../domain/types';
import { downloadText } from '../../lib/download';
import { saveBlob } from '../../lib/scorecard/save';
import { builtInBlocks, reportFile } from './reportDocs';
import { fmtDateTime } from '../../lib/time';
import { Empty, ErrorBox, Icon, Loading } from '../../ui/kit';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { AnswerBox, OwnFindings, type FindingDraft } from './Findings';
import { ProfileCard } from './ProfileRead';
import { ScorecardButton } from './Scorecard';
import { scoreCandidate, type FitState } from './scoring';

/** The percentage as a small coloured pill: green strong, gold good, amber possible, red weak. */
export function FitBadge({ score, band, state, onClick, label }: { score?: number; band?: string; state?: FitState; onClick?: () => void; label?: string }) {
  if (state === 'no_cv') return <span className="fit none" title="No CV on file, so there is nothing to score">No CV</span>;
  if (score === undefined || !band) return <span className="fit none" title="Not scored yet">—</span>;
  const inner = <>{score}%{state === 'stale' && <span title="Out of date — the CV, the JD or the candidate's details changed" aria-hidden="true">*</span>}</>;
  const title = `${label ?? 'Fit'}: ${score}% — ${({ strong: 'strong fit', good: 'good fit', possible: 'possible fit', weak: 'weak fit' } as Record<string, string>)[band]}${state === 'stale' ? ' (out of date)' : ''}. Click for the reasons.`;
  return onClick
    ? <button type="button" className={`fit ${band}`} onClick={(e) => { e.stopPropagation(); onClick(); }} title={title} aria-label={title}>{inner}</button>
    : <span className={`fit ${band}`} title={title}>{inner}</span>;
}

const TONE_ICON = { plus: '＋', minus: '−', note: '•' } as const;

/** The whole explanation of one score: why, the breakdown, the approach, the questions, and what to probe. */
export function FitReport({ fit, who, mandate, stale, onRescore, busy, findings, onFinding, onRemoveFinding, extra, profile }: { fit: FitScoreFull; who: string; mandate: string; stale?: boolean; onRescore?: () => void; busy?: boolean; /** more buttons for the row under the report (the scorecard) */ extra?: ReactNode; /** what kind of profile this is and how steady the career is, read from the CV */ profile?: ProfileRead | null;
  /** what the recruiter has recorded after speaking to the candidate, and how to record or remove one — when given, every question and probe gets a "Record what you found" box */
  findings?: ScreeningFinding[]; onFinding?: (d: FindingDraft) => Promise<void>; onRemoveFinding?: (id: string) => Promise<void> }) {
  const { settings } = useSettings(); const toast = useToast(); const r = fit.result; const adjustments = r.adjustments ?? []; const criteria = r.criteria ?? [];
  const mine = new Map((findings ?? []).map((f) => [f.key, f] as const)); const adjOf = (key: string) => adjustments.find((a) => a.key === key);
  const listed = new Set([...r.questions.map((q) => q.key), ...r.probes.map((p) => p.key)]); const own = (findings ?? []).filter((f) => !listed.has(f.key));
  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); toast.ok(`${what} copied`); } catch { downloadText(`${who.replace(/\s+/g, '-').toLowerCase()}-screening.txt`, text); toast.ok('Saved as a text file'); }
  }
  const sheet = () => screeningSheet(r, { name: who, mandate }, profile ? { label: profile.label, opinion: [...profile.opinion, profile.stability] } : null);
  function pdf() {
    const f = reportFile('builtin', who, mandate, builtInBlocks(r, { who, mandate, calculatedOn: fmtDateTime(fit.computed_at, settings.timezone), profile: profile ? { label: profile.label, opinion: [...profile.opinion, profile.stability] } : null }));
    saveBlob(f.name, new Blob([f.bytes as BlobPart], { type: 'application/pdf' }));
  }
  return (
    <div className="stack fit-report">
      <div className="fit-hero">
        <div className={`fit-num ${r.band}`} aria-label={`Fit ${r.score} percent`}>{r.score}<span>%</span></div>
        <div className="grow"><b className="fit-label">{r.label}</b> <span className="muted small">for {mandate}</span>
          <div className="fit-track" role="img" aria-label={`${r.score} out of 100`}><i className={r.band} style={{ width: `${r.score}%` }} /></div>
          <div className="tiny muted">Calculated {fmtDateTime(fit.computed_at, settings.timezone)} on this device from the CV and the job description</div></div>
        <button className="btn sm" onClick={pdf} title="Download the full built-in score report as a PDF" aria-label="Download the built-in score as a PDF"><Icon n="download" size={13} /> PDF</button>
      </div>
      {adjustments.length > 0 && <div className="fit-moved" role="status"><b>Your findings moved this score: {r.baseScore}% → {r.score}%</b><span className={r.score >= r.baseScore ? 'up' : 'down'}> ({r.score - r.baseScore >= 0 ? '+' : '−'}{Math.abs(r.score - r.baseScore)})</span>
        <ul className="fit-list small">{adjustments.map((a) => <li key={a.key}><b>{a.topic}</b> — {a.delta === 0 ? 'no change to the score' : `${a.delta > 0 ? '+' : '−'}${Math.abs(a.delta)} points`}{a.answer.trim() ? <span className="dim">: “{a.answer.trim().slice(0, 140)}”</span> : null}{a.read ? <div className="tiny muted">{a.read}</div> : null}</li>)}</ul></div>}
      {stale && <div className="banner warn" role="status"><div><b>Out of date.</b> The CV, the job description or the candidate’s details have changed since this was calculated.</div>{onRescore && <button className="btn sm" onClick={onRescore} disabled={busy}>{busy ? <span className="spinner" /> : 'Re-score now'}</button>}</div>}
      {r.confidence.level !== 'high' && <div className="banner warn" role="status"><div><b>{r.confidence.level === 'low' ? 'Low confidence.' : 'Treat with some care.'}</b> {r.confidence.notes.join(' ')}</div></div>}

      {profile && <ProfileCard p={profile} />}

      <section className="fit-sec" aria-label="Top reasons"><h3>Why this score — the top {r.reasons.length} reasons</h3>
        <ol className="fit-reasons">{r.reasons.map((x, i) => <li key={i} className={`${x.tone}${x.source === 'call' ? ' call' : ''}`}><span className="fit-ic" aria-hidden="true">{TONE_ICON[x.tone]}</span><div><b>{x.title}</b><div className="small dim">{x.detail}</div></div><span className="fit-imp tiny" title="Points of the 100 this accounts for">{x.tone === 'minus' ? '−' : x.tone === 'plus' ? '+' : ''}{x.impact}</span></li>)}</ol></section>

      <section className="fit-sec" aria-label="Score breakdown"><h3>How the {r.score} was made up</h3>
        <div className="fit-bars">{r.components.map((c) => (
          <div key={c.key} className={`fit-bar ${c.ratio === null ? 'na' : ''}`}><div className="row"><span className="grow small">{c.label}</span><span className="small tabular">{c.ratio === null ? 'not assessed' : `${c.points} / ${c.weight}`}</span></div>
            <div className="fit-track thin"><i style={{ width: `${c.ratio === null ? 0 : Math.round(c.ratio * 100)}%` }} /></div><div className="tiny muted">{c.detail}</div></div>))}</div></section>

      {criteria.length > 0 && <section className="fit-sec" aria-label="Your extra criteria"><h3>Your extra criteria for this mandate</h3>
        <ul className="fit-crit">{criteria.map((c, i) => <li key={i} className={c.met}><span className="fit-ic" aria-hidden="true">{c.met === 'yes' ? '✓' : c.met === 'partly' ? '½' : '✗'}</span><div className="grow"><b>{c.text}</b> <span className="tiny muted">{c.importance === 'must' ? 'must-have' : c.importance === 'important' ? 'important' : 'nice to have'}</span></div>
          <span className="tiny muted">{c.met === 'yes' ? (c.via === 'call' ? 'in your call notes' : 'in the CV') : c.met === 'partly' ? 'partly — your call notes' : c.via === 'call' ? 'not there — your call notes' : 'not shown in the CV'}</span></li>)}</ul></section>}

      <section className="fit-sec" aria-label="Suggested approach"><h3>Suggested approach</h3><ul className="fit-list">{r.approach.map((a, i) => <li key={i}>{a}</li>)}</ul></section>

      <section className="fit-sec" aria-label="Screening questions"><div className="row"><h3 className="grow">Questions to ask when you speak to {who.split(' ')[0] || 'them'}</h3>
        <button className="btn xs" onClick={() => copy(r.questions.map((q, i) => `${i + 1}. ${q.q}`).join('\n'), 'Questions')}><Icon n="copy" size={12} /> Copy</button></div>
        <ol className="fit-q">{r.questions.map((q, i) => <li key={q.key ?? i}><div>{q.q}</div><div className="tiny muted">Why: {q.why}</div>
          {onFinding && q.key && <AnswerBox itemKey={q.key} topic={q.label ?? (q.kind === 'skill' ? q.key.slice(6) : q.q.slice(0, 60))} kind={q.kind ?? 'general'} existing={mine.get(q.key)} adjustment={adjOf(q.key)} onSave={onFinding} onRemove={onRemoveFinding} />}</li>)}</ol></section>

      <section className="fit-sec" aria-label="Things to probe"><h3>Probe — missing or unclear in the CV</h3>
        {r.probes.length === 0 ? <div className="small muted">Nothing stands out as missing.</div> : <ul className="fit-list">{r.probes.map((p, i) => <li key={p.key ?? i}><b>{p.topic}.</b> {p.detail}
          {onFinding && p.key && <AnswerBox itemKey={p.key} topic={p.topic} kind="general" existing={mine.get(p.key)} adjustment={adjOf(p.key)} onSave={onFinding} onRemove={onRemoveFinding} />}</li>)}</ul>}</section>
      {onFinding && onRemoveFinding && <section className="fit-sec" aria-label="Your own findings"><h3>Anything else you found out</h3><OwnFindings findings={own} adjustments={adjustments} onSave={onFinding} onRemove={onRemoveFinding} /></section>}

      <div className="row wrap"><button className="btn" onClick={() => copy(sheet(), 'Screening sheet')}><Icon n="copy" size={14} /> Copy the whole screening sheet</button>
        {onRescore && !stale && <button className="btn" onClick={onRescore} disabled={busy}>{busy ? <span className="spinner" /> : <><Icon n="refresh" size={14} /> Re-score</>}</button>}{extra}</div>
      <p className="tiny muted fit-note">How this works: fixed, readable rules compare the words in the CV with the words in the job description (skills, years — the range on the mandate or, if none, the JD —, the level in the job title, industry, qualifications, location). It runs on your device — the CV and the JD are not sent to any AI service. It can only see what the CV says, so a missing skill may simply be unwritten: use it to rank and to prepare the call, not to decide.</p>
    </div>
  );
}

/**
 * A fit report you can act on: record what you found out on the call (the score updates at once), remove a finding, re-score.
 * Used on the candidate's profile and in the side panel on the mandate page.
 */
export function FitLive({ fit, candidateId, mandateId, who, mandate, stale, onChanged }: { fit: FitScoreFull; candidateId: string; mandateId: string; who: string; mandate: string; stale?: boolean; onChanged?: () => void }) {
  const qc = useQueryClient(); const toast = useToast(); const { run, busy } = useAction();
  const findings = useQuery({ queryKey: ['findings', candidateId, mandateId], queryFn: () => api.findings(candidateId, mandateId) });
  // the profile read comes from the stored text of the CV the score was made from — so it is there for every candidate already scored, with nothing to recalculate
  const cvText = useQuery({ queryKey: ['cv-text', fit.cv_file_id], queryFn: () => api.fileText('cv', fit.cv_file_id as string), enabled: !!fit.cv_file_id, staleTime: 300_000 });
  const profile = useMemo(() => (cvText.data ? readProfile(cvText.data) : null), [cvText.data]);
  const refresh = async () => { await Promise.all([['fit'], ['scores'], ['findings'], ['mandate-findings'], ['cv-ids']].map((k) => qc.invalidateQueries({ queryKey: k }))); onChanged?.(); };
  async function rescore() { const o = await run(async () => { const x = await scoreCandidate(candidateId, mandateId); if (!x.ok) throw new Error(x.message); return x; }, { success: 'Score updated' }); if (o) await refresh(); }
  async function save(d: FindingDraft) {
    const before = fit.result.score;
    const o = await run(async () => { await api.saveFinding({ ...d, ...storedReading(d.kind, d.answer), candidate_id: candidateId, mandate_id: mandateId }); const x = await scoreCandidate(candidateId, mandateId); if (!x.ok) throw new Error(x.message); return x; });
    if (o) { toast.ok(o.score === before ? 'Saved — the score stays at ' + o.score + '%' : `Saved — the score is now ${o.score}% (was ${before}%)`); await refresh(); }
  }
  async function remove(id: string) {
    const o = await run(async () => { await api.deleteFinding(id); const x = await scoreCandidate(candidateId, mandateId); if (!x.ok) throw new Error(x.message); return x; }, { success: 'Finding removed — the score is back to what the CV and JD give' }); if (o) await refresh();
  }
  return <FitReport fit={fit} who={who} mandate={mandate} stale={stale} onRescore={rescore} busy={busy} findings={findings.data ?? []} onFinding={save} onRemoveFinding={remove} profile={profile}
    extra={<ScorecardButton fit={fit} candidateId={candidateId} mandateId={mandateId} who={who} mandate={mandate} findings={findings.data ?? []} stale={stale} />} />;
}

/** One candidate's score for one mandate, fetched on open — as a side panel. Can re-score. */
export function FitDrawer({ candidateId, mandateId, who, mandate, onClose, stale, onChanged }: { candidateId: string; mandateId: string; who: string; mandate: string; onClose: () => void; stale?: boolean; onChanged?: () => void }) {
  const q = useQuery({ queryKey: ['fit', candidateId, mandateId], queryFn: () => api.fit(candidateId, mandateId) });
  const { run, busy } = useAction();
  async function rescore() {
    const r = await run(async () => { const o = await scoreCandidate(candidateId, mandateId); if (!o.ok) throw new Error(o.message); return o; }, { success: 'Score updated' });
    if (r) { await q.refetch(); onChanged?.(); }
  }
  return (
    <Modal drawer wide onClose={onClose} title={`Fit — ${who}`}>
      {q.isLoading ? <Loading /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : !q.data ? <Empty title="Not scored yet"><button className="btn primary" onClick={rescore} disabled={busy}>{busy ? <span className="spinner" /> : 'Score now'}</button></Empty>
        : <FitLive fit={q.data} candidateId={candidateId} mandateId={mandateId} who={who} mandate={mandate} stale={stale} onChanged={() => { void q.refetch(); onChanged?.(); }} />}
    </Modal>
  );
}
